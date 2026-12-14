# Wayfinder tracker (local markdown)

- `map.md`: the map (label `wayfinder:map`). Index only.
- `tickets/NNN-slug.md`: child tickets. Front matter: `type` (research|prototype|grilling|task), `status` (open|closed), `assignee` (claim; empty = unclaimed), `blocked-by` (ticket ids).
- Frontier = open, unclaimed tickets whose `blocked-by` are all closed.
- A closed ticket ends with a `## Resolution` section.
- `research/`: findings files written by research tickets.
