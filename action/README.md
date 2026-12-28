# The recorder

`action.yml` runs three scripts, one after the other: `check-pull-request.ts` reads the description,
`record-pull-request.ts` films both branches, and `publish-pull-request.ts` posts the comment.

`record.ts` is the place to start reading. The rest is in these folders:

| Folder | What it does |
| --- | --- |
| `app/` | Starts the app and prepares the browser for a login. |
| `browser/` | Opens a page, waits for it and takes screenshots. |
| `steps/` | Finds what a step names, and clicks, types or looks. |
| `sight/` | Decides what a visitor can see on a page. |
| `film/` | Records a take and turns it into a clip with captions. |
| `compare/` | Finds what looks different between two pictures. |
| `publish/` | Stores the clips and writes the comment on GitHub. |
