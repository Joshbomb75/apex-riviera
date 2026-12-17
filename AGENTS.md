# APEX Riviera

Choose by the **playable versions the user asks you to implement**. A patch
version counts. Several features in one build count once. Version numbers
in feedback, comparisons and plans alone do not request implementation.

| Requested outcome | What to do |
| --- | --- |
| Routine fix, minor change, investigation, planning, review or documentation | Work directly and run proportionate checks. No automatic Goal or team. |
| Implement one playable version | Run the [full version workflow](docs/version-workflow.md) once. Assign a fresh developer, independent reviewer and separate gameplay tester. A persistent Goal is optional. |
| Implement two or more versions | Use one persistent Codex Goal where supported and authorized. Run that same workflow in order with a fresh team and separate verified build for **each** version. |

Before version work, read the [approved plan](ROADMAP.md#release-plan),
the matching detailed sections, shared commitments, linked playtest notes
and [workflow](docs/version-workflow.md). Include intermediate milestones in
a requested range. Honour an explicit list and stopping point.

Only the coordinator manages the Goal, queue and acceptance. Assigned agents
follow their own briefs without recreating the team. On resume, preserve
work, active agents, checks and approvals. A side task does not change the
Goal. Leave accepted builds closed.

Before each playable version, record [what must pass](docs/version-workflow.md#finish-line)
and how to verify it. Block handoff for missing or failed required checks,
any regression this version introduces, or a verified problem that materially
affects driving, saves or race results. Record the reproduction for other
findings and defer the fix. Keep independent review and exact-build Windows
verification intact.

Default to **playtests only**. Check authorization before sharing source or
builds. Keep the default branch, stable download, release tags and existing
releases intact. Publication requires a separate explicit request. Never tag
a playtest to start CI. Keep credentials, private records and raw logs out of Git.
