## What’s new in v0.2.12

This release simplifies the interface and fixes problems with planning, saving and sound search.

### A simpler layout
- Today's four stat cards are now a single summary line, with **Import from TODO** alongside it.
- Completed tasks now live only in **Completed Work**. The Completed tab in TODO and the completed tasks section in Archive are gone.
- Removed the Weekly Insights card from Week, and the stats and "Recently used" sections from Templates.
- Removed the Timer style and Repeat badge settings.

### Planning fixes
- Tasks captured in the Inbox or imported from TODO now go into the next free time instead of 12:00 AM.
- Planning a block from a weekly priority now links the block to that task and keeps its Important and Urgent flags.
- Reordering weekly priorities no longer changes the order of unrelated TODO items. The arrows are disabled where day or priority already sets the order.
- Notes in Completed Work now show as normal text, and TODO search no longer matches hidden formatting data.

### More reliable saving
- Distractions you log during a session are now saved and still there after a restart.
- Reordering blocks and applying or saving templates now either finishes completely or changes nothing.
- Focus time is saved every 30 seconds, when focus stops and when you quit, instead of every second.

### Sound
- Fixed radio search paging, and improved how Archive and radio searches handle errors.
- Fixed cases where the wrong track could start playing, and problems with looping and removing tracks in the queue.
- Links to private or local IPv6 addresses are now blocked, as IPv4 ones already were.

## Notes

This release does not change the database format. Your existing planner data, tasks, templates, notes and sound library carry over.
