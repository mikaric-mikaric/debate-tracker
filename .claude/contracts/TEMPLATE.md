# <version>: <name of the feature>

<!-- The writer fills in every part and deletes these comments. Write "None" where there is nothing, so that nobody has to
ask whether it was forgotten. Everything the other agent needs is here or in a file that is named here. When to use a
contract, and who writes it: .claude/CLAUDE.md -->

- **Written by:** <model>
- **Carried out by:** <model>
- **Starts from commit:** <hash>

## Goal

<!-- One to three sentences: who can do what afterwards. -->

## Not part of this

<!-- What someone could think belongs here, but does not. -->

## Files

Change only these. Read first: <files, or sections of docs/code.md, that show how to do it>

| File | New or changed | What it gets |
|---|---|---|
| | | |

Already done by the writer: <shared files, such as `lib/routes.js` or a step in `lib/db/upgrades.js`>

## Exact shapes

<!-- Whatever two files or two agents must agree on, precisely enough that nobody has to guess. -->

**Addresses**

| Method and path | `access` | Is sent (with the check) | Is answered | Refuses with |
|---|---|---|---|---|
| `PUT /api/teams/:team/name` | `user` | `{ name }`, `FIELD.teamName` | `{}` | 404 outside the team, 403 for its speakers |

**Tables and columns:** <name, type, index, what happens when the person or team is deleted>

**Functions:** <file, name, what it takes and gives>

## Who may do what

<!-- "yes", "404" or "403". -->

| | Speaker, own | Speaker, someone else's | Student in the same group | The team's coach | Admin | Outside the team |
|---|---|---|---|---|---|---|
| See | | | | | | |
| Change | | | | | | |

## Texts

| English | Serbian (Latin script) |
|---|---|
| | |

## Acceptance tests

The writer has written these. They fail now, and have to pass at the end: <file, and the names of the tests>

## Already decided

<!-- Choices that would otherwise be made again, each with its reason in a few words. -->

## Rules for the agent that carries this out

1. Change only the files listed above, and never the acceptance tests. You may add tests of your own.
2. If something here is wrong, missing or contradicts the code, **stop and report it**. Do not guess, and do not work around it.
3. Run `npm run format`, `npm run lint` and `node --test --test-reporter=dot "test/*.test.js"`. If a check fails and you cannot fix it within these files, report that.
4. Commit your work. Do not push, and do not change the version.
5. Report in at most 10 lines: what is done, the result of each check, and everything that differs from this contract.
