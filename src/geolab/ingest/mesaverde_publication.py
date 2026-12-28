"""Render the reviewed script that publishes a built Mesaverde release from hosted pages.

The script carries decisions, not measurements: the new pages are assembled from the published
``paired-0.2`` pages and compared with the offline build before the transaction is committed.
"""

import hashlib
from collections.abc import Iterable, Mapping

from geolab.dataset_profile import profile_insert, sql_json, sql_text
from geolab.public_data import SECTIONS, PublicSnapshot

# Text and integer fields only: JSON numbers print differently in Python and PostgreSQL.
# Values are covered by original_value, and the script copies them without changes.
_CHECKED = {
    "samples": ("sample_id", "original_sample_label", "well_id", "source_locator"),
    "experiments": (
        "experiment_id", "sample_id", "protocol_reference", "description", "source_locator",
    ),
    "results": (
        "experiment_id", "series_id", "step_id", "step_index", "replicate_index", "sample_id",
        "property_code", "unit_code", "cycle_index", "branch", "effective_condition_set_id",
        "original_value", "original_unit", "source_locator", "processing_reference",
    ),
    "conditions": (
        "experiment_id", "condition_set_id", "condition_id", "sample_id", "kind_code",
        "unit_code", "original_value", "original_unit", "source_locator",
    ),
}  # fmt: skip


def _checksum(section: str, rows: Iterable[Mapping]) -> str:
    lines = sorted(
        "|".join("" if row.get(name) is None else str(row[name]) for name in _CHECKED[section])
        for row in rows
    )
    return hashlib.md5("\n".join(lines).encode(), usedforsecurity=False).hexdigest()


def _cell(row: Mapping) -> tuple:
    """Identify a reading. Summary curves share one pressure column, detailed ones do not."""
    owner = None if row["source_file_id"] == "detail" else row["experiment_id"]
    return row["source_file_id"], row["source_locator"], row["property_code"], owner


def _decisions(source: PublicSnapshot, release: PublicSnapshot) -> dict:
    """Describe the release as changes to rows that are already published."""
    capillary = {
        row["experiment_id"]
        for row in source.experiments if row["analysis_type"] == "micp"
    }
    new_rows = {
        _cell(row): row
        for row in release.results if row["property_code"] in ("capillary_pressure", "saturation")
    }
    curves = {}
    for row in source.results:
        if row["experiment_id"] not in capillary:
            continue
        new = new_rows.get(_cell(row))
        if new is None:
            continue
        curve = curves.setdefault(row["experiment_id"], {
            "from": row["experiment_id"], "to": new["experiment_id"], "sample": new["sample_id"],
            "set": new["effective_condition_set_id"], "cycle": new["cycle_index"],
            "branch": new["branch"], "note": None, "steps": {},
        })
        if new["processing_reference"] != row["processing_reference"]:
            curve["note"] = new["processing_reference"].rsplit("; ", 1)[-1]
        curve["steps"][row["step_id"]] = new["step_index"]
    kept = {row["sample_id"] for row in release.samples}
    return {
        "curves": list(curves.values()),
        "experiments": [
            row for row in release.experiments
            if row["analysis_type"] == "micp"
        ],
        "conditions": list(release.conditions),
        "unusedSamples": [
            row["sample_id"] for row in source.samples if row["sample_id"] not in kept
        ],
    }


def _check(snapshot: PublicSnapshot, relation: str, version: str, message: str) -> str:
    tests = []
    for section in SECTIONS:
        rows = getattr(snapshot, section)
        where = f"from {relation} where version={sql_text(version)} and section='{section}'"
        test = f"(select count(*) {where})<>{len(rows)}"
        if section in _CHECKED and rows:
            line = "||'|'||".join(
                f"coalesce(record->>'{name}','')" for name in _CHECKED[section]
            )
            test += (
                f"\n or (select md5(string_agg({line},E'\\n' order by ({line}) collate \"C\"))"
                f" {where})<>'{_checksum(section, rows)}'"
            )
        tests.append(test)
    condition = "\n or ".join(tests)
    return f"do $$ begin\n if {condition}\n then raise exception '{message}'; end if;\nend $$;\n"


def release_sql(
    source: PublicSnapshot, release: PublicSnapshot, profile: dict, card: dict | None
) -> str:
    """Return one transaction that adds the release. It fails if anything differs."""
    old, new = source.metadata.ref, release.metadata.ref
    dataset, before, after = (
        sql_text(value) for value in (new.dataset_id, old.version, new.version)
    )
    meta = release.metadata
    catalog = ",".join(
        sql_text(value) for value in (
            meta.title, meta.publisher, meta.source_url, meta.license_id, meta.license_url,
            meta.attribution,
        )
    )
    return f"""-- Publishes {new.dataset_id}/{new.version}. Generated by geolab.ingest.mesaverde_release.
-- Run once, only with the owner's explicit approval. Any difference cancels the transaction.
begin;
set local standard_conforming_strings = on;
set local statement_timeout = '10min';
do $$ begin
 if not exists (
   select 1 from geolab.releases r
   join public.geolab_published_catalog c using (dataset_id,version)
   where r.dataset_id={dataset} and r.version={before}
   and r.status='published' and r.rights_review='approved' and r.redistribution_allowed
 ) then raise exception 'The source release is not approved for redistribution'; end if;
 if exists (select 1 from geolab.releases where dataset_id={dataset} and version={after})
 then raise exception 'The release already exists'; end if;
end $$;
create temporary table release_rows on commit drop as
select version,section,record from public.geolab_public_dataset_pages
cross join lateral jsonb_array_elements(records) as item(record)
where dataset_id={dataset} and version={before};
{_check(source, 'release_rows', old.version, 'Published source pages differ from the reviewed snapshot')}
create temporary table release_decisions(body jsonb) on commit drop;
insert into release_decisions values (
{sql_json(_decisions(source, release), indent=None)});
create temporary table release_curves on commit drop as
select c->>'from' as old_id,c->>'to' as new_id,c->'steps' as steps,c->>'note' as note,
 jsonb_build_object('experiment_id',c->'to','sample_id',c->'sample','cycle_index',c->'cycle',
  'branch',c->'branch','effective_condition_set_id',c->'set') as changes
from release_decisions cross join lateral jsonb_array_elements(body->'curves') as item(c);

insert into release_rows
select {after},r.section,r.record||jsonb_build_object('version',{after})
from release_rows r
where r.section='samples' and not exists (
  select 1 from release_decisions where body->'unusedSamples' ? (r.record->>'sample_id'))
union all
select {after},r.section,r.record||jsonb_build_object('version',{after})
from release_rows r where r.section='experiments' and r.record->>'analysis_type'<>'micp'
union all
select {after},'experiments',e from release_decisions
cross join lateral jsonb_array_elements(body->'experiments') as item(e)
union all
select {after},'conditions',c from release_decisions
cross join lateral jsonb_array_elements(body->'conditions') as item(c);
insert into release_rows
select {after},'results',r.record||jsonb_build_object('version',{after})
from release_rows r where r.version={before} and r.section='results' and not exists (
  select 1 from release_rows e where e.version={before} and e.section='experiments'
  and e.record->>'analysis_type'='micp' and e.record->>'experiment_id'=r.record->>'experiment_id')
union all
select {after},'results',r.record||c.changes||jsonb_build_object('version',{after},
  'step_index',c.steps->(r.record->>'step_id'),
  'processing_reference',nullif(concat_ws('; ',r.record->>'processing_reference',c.note),''))
from release_rows r join release_curves c on c.old_id=r.record->>'experiment_id'
where r.version={before} and r.section='results';
{_check(release, 'release_rows', new.version, 'Assembled pages differ from the reviewed build')}
insert into geolab.releases(dataset_id,version,license_id,license_url,attribution,rights_review,
 redistribution_allowed,commercial_training_allowed,review_notes,reviewed_at,status,transform_version)
select dataset_id,{after},license_id,license_url,{sql_text(meta.attribution)},rights_review,
 redistribution_allowed,commercial_training_allowed,
 'Restructured from {old.version} under the same reviewed terms. Reported values are unchanged.',
 now(),'published','geolab-mesaverde-release-v1'
from geolab.releases where dataset_id={dataset} and version={before};
with ordered as (
  select section,record,row_number() over (partition by section order by
    case when section='samples' then record->>'sample_id' else record->>'experiment_id' end collate "C",
    coalesce(record->>'series_id',record->>'condition_id') collate "C",
    (record->>'step_index')::integer,(record->>'replicate_index')::integer) as ordinal
  from release_rows where version={after}
), pages as (
  select section,((ordinal-1)/500)::integer as page,count(*)::integer as row_count,
   jsonb_agg(record order by ordinal) as records
  from ordered group by section,((ordinal-1)/500)::integer
  union all
  select section,0,0,'[]'::jsonb
  from unnest(array['samples','experiments','results','conditions','fluids']) as s(section)
  where not exists (select 1 from ordered o where o.section=s.section)
)
insert into public.geolab_public_dataset_pages(dataset_id,version,section,page,row_count,records)
select {dataset},{after},section,page,row_count,records from pages;
{profile_insert(profile, card)}insert into public.geolab_published_catalog(dataset_id,version,title,publisher,source_url,
 license_id,license_url,attribution)
values ({dataset},{after},{catalog});
commit;
"""
