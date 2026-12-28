# Contributing

Fixes, new monitors and reports from real screens are all welcome. By sending a change you agree to share it under the project's [licence](LICENSE).

## Add your monitor's menu names

This is the most useful thing you can send. Copy an entry in `lib/menus.js`, change the names, and add it to the list near the end of that file. The top of the file explains each field.

- **Copy names from the monitor's own menu or its manual**, spelled as they appear. A wrong name sends people to the wrong setting, so leave out anything you can't check. The app falls back to plain words.
- **Say where they came from**: your own monitor (with its model and firmware) or a link to the manual.
- **Mark an entry `checked` only after a full run on a real one.** It lets the app change more by itself.

## Tell us how a real run went

Most monitors have only been rehearsed with pretend ones. A report helps even if everything worked: the monitor's model, how it's connected, your phone, which step you reached and what the screen said.

Don't attach anything from `.data/`. It holds the private key for your phone link.

## Before you send a change

```powershell
npm install
npm test
```

The tests use pretend monitors and phones, so they never touch your screens. `npm run demo` shows the app the same way.

- Keep the copyright line at the top of each file, and add it to new ones.
- Nothing may change a monitor or Windows setting until the user continues, and **Put back what I had** must be able to undo it.
- Keep the interface in neutral greys. Coloured surroundings affect how people judge colour.
