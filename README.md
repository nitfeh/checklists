# @nitfeh/checklists

A TypeScript library that reads, checks and converts aircraft checklists.

Avionics displays and electronic flight bag applications each load checklists from a file format of their own. This package defines one model, the `ChecklistFile`, and converts between that model and six of those formats. The writer reports what a format leaves out or stores in another form. A few changes are not reported: [Write files and handle losses](https://www.nitfeh.com/en/packages/checklists/guides/writing) lists them.

## Documentation

The documentation is at [nitfeh.com/en/packages/checklists](https://www.nitfeh.com/en/packages/checklists).

- [Getting started](https://www.nitfeh.com/en/packages/checklists/getting-started) installs the package and builds a first program in four steps.
- [Core concepts](https://www.nitfeh.com/en/packages/checklists/concepts) defines the model and the five kinds of diagnostic.
- [API](https://www.nitfeh.com/en/packages/checklists/reference/api) lists every function and constant.

## Install

```bash
pnpm add @nitfeh/checklists
```

The package is ES modules only and includes its type declarations. It runs on Node.js 20 or later and in browsers. [zod](https://zod.dev) 4 is its only dependency.

## Example

Parse a checklist from text, then write it as a file for a Dynon SkyView display.

```ts
import {
  Format,
  WriteStatus,
  parseChecklistText,
  writeChecklistFile,
} from '@nitfeh/checklists';

const text = `
Name: Cessna 172S

# Normal
## Before takeoff
Flight controls .. FREE AND CORRECT
Mixture .. RICH
caution: Do not exceed 1800 RPM during the run-up
`;

const { file, problems } = parseChecklistText(text);
console.log(problems);

const result = await writeChecklistFile(file, Format.DynonSkyview);
if (result.status === WriteStatus.Written) {
  console.log(result.fileName);
  console.log(new TextDecoder().decode(result.bytes));
  console.log(result.losses.map((loss) => loss.code));
}
```

Output:

```text
[]
CHECKLIST.txt
CHKLST0.TITLE, Before takeoff
CHKLST0.LINE1, Flight controls -
CHKLST0.LINE2,   FREE AND CORRECT
CHKLST0.LINE3, Mixture - RICH
CHKLST0.LINE4, CAUTION: Do not exceed 1800 RPM
CHKLST0.LINE5,   during the run-up

[
  'metadataLeftOut',
  'groupTitleLeftOut',
  'lineWrapped',
  'itemTypeSpelledOut',
  'lineWrapped'
]
```

The text has no problems. The format stores no aircraft name, no group titles and no caution items, and its lines are 31 characters wide. The writer reports each of these differences as an export loss: a code, with the fields that locate it in the file.

## Features

- **Checklist text.** `parseChecklistText` and `formatChecklistText` read and write a plain-text format for authoring.
- **File formats.** `readChecklistFile` detects the format of a file and reads it. `writeChecklistFile` writes a file in any of the six formats.
- **Export losses.** `findExportLosses` reports what a format cannot represent, before a file is written.
- **Validation.** Every object of the model has a zod schema. `parseChecklistFile` validates stored JSON, and `findChecklistProblems` reports structural defects.
- **Design guidance.** `findGuidanceCautions` compares a file with published guidance on checklist design and cites the source of each check.
- **Comparison.** `compareChecklists` and `compareChecklistFiles` compute the difference between two versions.
- **Libraries.** `findLibraryStatus`, `takeLibraryUpdate` and `promoteToLibrary` keep copies of a checklist in step with a shared library.

Three properties hold across the package:

- A function that reads text or bytes does not throw. It returns a result with a status and its diagnostics.
- A diagnostic is a code with structured fields. The package contains no user-facing text, so an application supplies the wording in its own languages.
- The package performs no file or network I/O. A reader takes a `Uint8Array` and a writer returns one.

## Formats

| Format                | The file is for         | Opened on | File name         |
| --------------------- | ----------------------- | --------- | ----------------- |
| `Format.DynonSkyview` | Dynon SkyView           | aircraft  | `CHECKLIST.txt`   |
| `Format.Afs`          | Advanced Flight Systems | aircraft  | `CHKLST.AFD`      |
| `Format.Grt`          | GRT                     | aircraft  | `CHECKLIST.txt`   |
| `Format.GarminAce`    | Garmin avionics         | aircraft  | `chklist.ace`     |
| `Format.GarminPilot`  | Garmin Pilot            | EFB       | `checklists.gplt` |
| `Format.Foreflight`   | ForeFlight              | EFB       | `checklists.fmd`  |

The package also reads and writes its own JSON file, with the extension `.ncl`, which stores every property of the model.

## Limits

The package does not determine whether a checklist is correct or complete for an aircraft. The aircraft manufacturer's checklist and the aircraft's placards remain the authority. Compare every exported file with them before it is used in flight.

## Development

```bash
pnpm install
pnpm test:run
pnpm lint
pnpm typecheck
pnpm build
```

`pnpm test:browser` runs the same tests in Chromium and WebKit.

## Releasing

Bump `version` in `package.json`. Merging it to `main` tags the commit, creates a GitHub release and publishes to npm.

## License

[GPL-3.0](LICENSE)

The published JavaScript is minified. The source of each version is at its tag in [nitfeh/checklists](https://github.com/nitfeh/checklists/tags).
