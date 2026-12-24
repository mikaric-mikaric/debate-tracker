# Working on Debate tracker

This repository is public. Never write the live server's name or address, an account, a password or a real person's data into a file, a commit or a pull request. Private notes go into `CLAUDE.local.md`, which git ignores.

## Where to look

Read only the part you need.

- `docs/code.md`: how the code is put together. "How to add something" has the steps for an address, a permission, a table, a tab, a text and a setting. "Rules that the tests check" says what makes `npm test` fail.
- `docs/using.md` and `docs/hosting.md`: change them together with what they describe.
- The first lines of every file say what it is for.

## How big is the change?

| Size | How |
|---|---|
| **Small**: only the look or layout. No new behaviour, data, permissions or server code | Make the change, run lint and tests, take one or two screenshots (one wide, one phone). Its review can wait for the next version, or until just before `main` |
| **Ordinary**: everything between small and large, also when it touches 10 files or more | Write it all in this session, with tests. No contract and no agents that build: each of them reads the code again |
| **Large**: too much for one session, or several big parts that share almost no files | Write a contract first, see [Contracts](#contracts) |

## Before you commit

1. A change of behaviour has a test. A fix has a test that fails without the fix. A permission is tested both ways.
2. Run `npm run format`, then the checks. These print little when all is well:
   - `npm run lint`
   - `node --test --test-reporter=dot "test/*.test.js"` (the same tests as `npm test`)
   - `npm run test:browser`, when the page changed
   - `npm run coverage`, when the server changed
3. When the app itself changed, raise the version in `package.json` and `package-lock.json`: the middle number for something new, the last one for a fix. The commit's first line has the version and what people will notice.

## Review

Every commit is reviewed before it reaches `main`, by another model than the one that wrote it. The only exception is in step 1, for when Fable cannot start.

1. Commit first. Then start the `reviewer` agent for the whole version, not for each commit:

   | Written by | Run `reviewer` with |
   |---|---|
   | Haiku or Sonnet | its own model (Opus) |
   | Haiku or Sonnet, and it touches `lib/teams/access.js`, `lib/db/upgrades.js`, `lib/accounts/` or `lib/sharing/` | `model: fable` |
   | Opus, also when it wrote only a part | `model: fable` |
   | Fable, also when it wrote only a part | its own model (Opus) |

   If both Opus and Fable wrote parts, use `model: fable` and tell the user that it also reviewed some of its own work.

   Fable can refuse to start because it needs usage credits. Then one reviewer with `model: sonnet` reviews the whole version, also the parts that Sonnet wrote. Do not split the review between two reviewers. Tell the user, and say if Sonnet reviewed some of its own work. If there is no agent called `reviewer`, start a `general-purpose` agent with the model from the table and "Read .claude/agents/reviewer.md. You are that reviewer: follow it exactly, and use only the tools it lists."
2. Tell it only the commits (`origin/main..HEAD`, or from the last commit that was accepted), the contract's path if there is one, and which model wrote the code. Do not explain or defend the code: the reviewer has to judge it without that.
3. **ACCEPT**: the version is ready. **RETURN**: fix every finding, commit, and send the new commits to the same reviewer. If you are sure that a finding is wrong, answer it with proof, such as a test, and let the reviewer decide.
4. After two RETURNs for one version, stop and show the user what is left.
5. Tell the user the verdict and what was returned. If no review ran, say so. Never call such a version accepted.

An ACCEPT is not permission to merge. The user merges.

## Contracts

A contract lets a cheaper model write the code without finding out or deciding anything again. Do not use one for a small or ordinary change: writing it would cost more than it saves.

1. Opus or Fable writes it. Copy `.claude/contracts/TEMPLATE.md` to `.claude/contracts/<version>-<name>.md` and fill it in after reading the code that it touches.
2. The same model writes the acceptance tests, and sees them fail because the feature is missing. Commit both, but push only when the tests pass.
3. Give the contract to a `general-purpose` agent with `model: sonnet`, or `model: haiku` for translations, docs and simple styles. The prompt is "Carry out .claude/contracts/<file>" and nothing that the contract already says.
4. Several contracts can run at the same time if they share no files. First change the files that several need (`lib/routes.js`, `lib/db/upgrades.js`, `public/rules.js`, `public/style.css`) yourself and commit that. Then give each agent `isolation: worktree`, and start its prompt with "First run `git switch -c <name> <hash of your last commit>`", because a worktree starts from `main` and would not have the contract. Afterwards `git merge <name>` each one, run the checks again on the result, and remove what is left with `git worktree remove` and `git branch -d`.
5. When an agent reports that the contract is wrong, correct the contract, not only the code.
6. Then the review, as above.

A contract describes the version it was written for. Later, the code and `docs/` are right, not the contract.
