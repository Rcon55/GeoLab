import {request} from './publicApi';
import type {Row} from './databaseQuery';
import type {PublishedDataset} from './publishedCatalog';
import type {QueryInput} from './scientificQuery';
import {validateReleaseIdentity} from './scientificIdentity';

const sections = ['samples', 'experiments', 'results', 'conditions', 'fluids'] as const;
type Section = typeof sections[number];
type Page = {section: Section; page: number; row_count: number};
export type PublicSource = {
  id: string;
  name: string;
  release: PublishedDataset;
  data: QueryInput;
};

export const publicSourceId = (release: PublishedDataset) =>
  'public:' + JSON.stringify([release.dataset_id, release.version]);

export async function loadPublicDataset(release: PublishedDataset): Promise<PublicSource> {
  const path = '/rest/v1/geolab_public_dataset_pages?';
  const filter = {
    dataset_id: 'eq.' + release.dataset_id,
    version: 'eq.' + release.version,
  };
  const fetchPages = async (parameters: Record<string, string>): Promise<unknown> =>
    (await request(path + new URLSearchParams({...filter, ...parameters}))).json();
  const index = await fetchPages({select: 'section,page,row_count', order: 'section,page', limit: '1000'});
  if (!Array.isArray(index) || index.length >= 1000) throw new Error('Invalid public dataset index.');
  if (!index.length) throw new Error('This catalog entry has no public database snapshot.');
  const pages: Record<Section, Page[]> = {samples: [], experiments: [], results: [], conditions: [], fluids: []};
  let total = 0;
  for (const entry of index) {
    const section = sections.find(section => section === entry?.section);
    if (!section || entry.page !== pages[section].length ||
        (entry.page > 0 && pages[section][entry.page - 1].row_count !== 500) ||
        !Number.isSafeInteger(entry.row_count) || entry.row_count < 0 || entry.row_count > 500) {
      throw new Error('Public dataset index has missing or invalid pages.');
    }
    pages[section].push(entry);
    total += entry.row_count;
  }
  if (sections.some(section => !pages[section].length) || total > 100_000) {
    throw new Error('Public dataset is incomplete or exceeds 100,000 records.');
  }

  const data: QueryInput = {samples: [], experiments: [], results: [], conditions: [], fluids: []};
  for (const section of sections) {
    for (let start = 0; start < pages[section].length; start += 12) {
      const block = pages[section].slice(start, start + 12);
      const batches = [];
      for (let i = 0; i < block.length; i += 4) batches.push(block.slice(i, i + 4));
      const records = await Promise.all(batches.map(async batch => {
        const response = await fetchPages({
          select: 'page,records', section: 'eq.' + section, order: 'page',
          page: 'in.(' + batch.map(entry => entry.page).join(',') + ')',
        });
        if (!Array.isArray(response) || response.length !== batch.length) {
          throw new Error('Public dataset pages changed while loading.');
        }
        return response.flatMap((entry, position) => {
          const expected = batch[position];
          if (entry?.page !== expected.page || !Array.isArray(entry.records) ||
              entry.records.length !== expected.row_count ||
              entry.records.some((row: Row | null) => row?.dataset_id !== release.dataset_id ||
                row.version !== release.version)) {
            throw new Error('Incomplete or unexpected public records.');
          }
          return entry.records as Row[];
        });
      }));
      data[section].push(...records.flat());
    }
  }
  validateReleaseIdentity(data);
  return {id: publicSourceId(release), name: release.title + ' · ' + release.version, release, data};
}
