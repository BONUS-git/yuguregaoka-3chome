# Documentation Standard

## Source of Truth

Git diff is the authoritative source.

Never rely on conversation history.

---

## Update Targets

| File | When to Update |
|------|----------------|
| README.md | Public interface or setup changes |
| CHANGELOG.md | Every feature or fix |
| spec.md | Requirement or behavior changes |
| .ai/ | Architecture, domain, or decision changes |

---

## Branch Documentation

For each feature branch, create a directory under `docs/` mirroring the branch name.

Example:

```
docs/
  feature/admin/shipping-info/
    README.md
    spec.md
    plan.md
    test.md
    review.md
```

| File | Purpose |
|------|---------|
| README.md | What this branch is and why it exists |
| spec.md | Requirements and acceptance criteria |
| plan.md | Execution plan and current progress |
| test.md | Test design including intentional coverage gaps |
| review.md | Review findings and outstanding issues |

These files allow an AI to reconstruct the exact work state at any point in time.

---

## README Sections

Every project's README.md has these sections, each under its own heading. A section whose subject does not
exist yet (nothing to run yet, say) is still there and says so (「まだない」).

| Section | Heading (one of) | Content |
|---------|------------------|---------|
| What it is | 概要・何か・とは・About | What the project is, for whom, in a few lines |
| Current stage | 今の段階・段階・状態・Status | The phase and the milestone (M) in progress, and what works now |
| How to run | 動かし方・使い方・確かめ方・始め方・Usage・Getting Started | How to run it, or how to check it |
| Layout | 構成・置き場・ディレクトリ・Structure | Where the main parts live |
| License | ライセンス・License | The license |

Keep the current stage up to date when the phase or the milestone moves.

---

## Rules

- Update only what changed.
- Documentation must reflect actual code, not intent.
