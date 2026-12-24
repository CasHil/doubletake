## Summary

The recorder now finds the places on a page that changed. It saves a close-up of each one, with the difference outlined, and the lines of text that changed. The results move to version 3. Version 2 still reads.

## Evidence

A lesson page of 390 by 18,808 pixels where one word changed. Before, `results.json` only had the two whole pages. Now it also has this pair:

| Before the change | After the change |
| --- | --- |
| <img src="https://github.com/CasHil/doubletake/blob/b7f17ac7ff7d78e434b557b6c4fe88522d6cc23e/look/spot-before.png?raw=true" width="380" alt="The text slide 4 tot 6 with a red outline."> | <img src="https://github.com/CasHil/doubletake/blob/b7f17ac7ff7d78e434b557b6c4fe88522d6cc23e/look/spot-after.png?raw=true" width="380" alt="The text slides 4 tot 6 with a green outline."> |

and the words `Ontdekken slide 4 tot 6` and `Ontdekken slides 4 tot 6`.

Views of a page that look the same, such as desktop and dark, share one set of pictures. The next pull request shows all this in the app.

New tests cover a long page with two changed places, a paragraph that pushes the rest down, and results of version 2.

## Merge Danger

**Door:** two-way. An app from before this change can't read version 3, so update the app and the action together.

**Blast Radius:** the recorder and the results file.
