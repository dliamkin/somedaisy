# Prompt for Claude Code: polls

Unzip this package into the root of the SomeDaisy repo so that `docs/POLLS.md` and
`docs/mocks-polls/` land in the existing `docs` folder. It only adds files. Then start a new
Claude Code chat in the repo and paste everything below the line.

---

I've added a design spec at `docs/POLLS.md` with reference screens in `docs/mocks-polls/` (open
`index.html` there; each mock is plain HTML with inline styles, so you can read sizes and spacing
from it). The mocks are dark mode only.

It adds polls: a group puts a set of options to a vote, and everyone picks a first choice, and a
second if the poll asks for one. The important part is where the options live. Every option is
an idea, but while a poll is open it holds its options, so they show in the poll and not among
the group's ideas. When the poll closes, the winner goes on a list.

The spec was written from mocks, screenshots and the README by someone who has not seen this
code. Treat the code as the truth about what exists, and the spec as the truth about what the
feature should do. Where the spec names a file or function, it is going by the README: check it.

Please work in this order, and stop for my go-ahead after each step:

**Step 0: look first, change nothing.** Read the spec and the mocks, then report:

- every place in the code that lists, counts or searches a group's ideas, and whether one shared
  filter can leave out the ideas a poll holds
- how the idea's own page decides what to show, so a held idea can drop its votes and "Plan it"
- how finding a day was built (its tables, functions, card on the group's page and
  notifications), since polls follow the same shape
- how the New idea screen handles a pasted link, so "Add an option" can reuse it
- how the row of plans under "Coming up" is built, so the row of polls can match it
- the database update you propose: its number, tables, the two new things on an idea, its
  functions, and how the rule about who can see picks is kept in the database
- how a copy of the app from before this update will behave
- your answer to each of the five points in section 11 of the spec, for me to confirm
- anything in the spec that conflicts with the code
- your plan as a list of commits, following the seven steps in section 13 of the spec

**Steps 1 to 7:** as in section 13 of the spec, one step at a time.

Rules:

- The rules of a poll live in database functions. The app does not write the poll tables
  directly, and the person acting is taken from who is signed in.
- Starting a poll, and closing one, each happen in a single database call, so neither can be half
  done.
- Pure rules (scores, order, ties) go in `src/lib/` with tests. The database's side gets tests
  in `supabase/tests/`, including one that checks the database and the app agree on a winner.
- Reuse what exists: the link-preview helper, the idea form's pieces, the list chooser, the
  sideways row, sheets, and the nudge limits. Do not write second copies.
- Use the theme tokens. No screen or component has a color value of its own.
- Show me the database update before running anything. I run updates in the Supabase SQL editor,
  so give me the exact file to paste.
- Don't add a package without telling me what it is for and checking it suits our Expo version.
- Update `src/lib/privacy.ts` and the README in the same change as the code they describe.
- All interface text: plain words, short sentences, no em dashes.
- Don't commit or push until I've looked at each step. I test on the website and on an Android
  phone, from Windows.
- If something in the spec is unclear, ask me instead of guessing.
