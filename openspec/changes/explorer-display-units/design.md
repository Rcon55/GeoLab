## Design
Sources retain raw rows for inspection and filtering. Mapped numeric values are prepared in a canonical column representation, keyed to immutable source rows. Changing display preferences projects those values without editing the source or filter definitions. Database scalar groups and sample depth contribute their declared units.

Profiles are SI, Metric oilfield and US oilfield. They provide defaults for supported quantities. Per-axis overrides update the crossplot and its linked views. Filtered source tables use the profile across all mapped columns. Numeric filter settings use the stated source unit and decimal convention. Unit-dependent chart bounds reset when display units change. Units outside the shared capability continue to display in source units.

Pressure and capillary pressure are distinct quantities. Pressure factors for bar, standard atmosphere, technical atmosphere and psi follow the [NIST SI Guide](https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b9). No jurisdiction is assigned a mandatory profile.
