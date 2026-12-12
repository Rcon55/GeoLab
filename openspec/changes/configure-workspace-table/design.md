# Design

The docked table holds filter drafts, applied rows, sort order and a list of source column indices. Reuse the Explorer filter editor and predicates. Applying filters validates all conditions and returns to page one. Sort the filtered rows before pagination. Columns containing only numeric nonempty values sort as numbers using the source decimal convention. Other columns sort as text, with empty values last in either direction.

Visibility, order, filtering and sorting are view settings. Hidden columns retain their source indices and may still be sorted or filtered. Move columns with labeled buttons that are keyboard operable. Keep at least one visible column. Reset columns returns to the source order and visibility.
