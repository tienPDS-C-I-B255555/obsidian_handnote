Handnote for Obsidian
An infinite canvas for handwriting, sketches, and visual notes inside Obsidian.

Work through equations by hand, draw a diagram, or combine text and images beside your Markdown. Move around the canvas without extending the note's visible drawing area.
Demo
<!--
Add your own screenshots or GIFs here.
Suggested file: assets/demo.png
Remove the comment markers around the image line below after adding the file.
-->
<!-- ![Handnote canvas with handwriting, shapes, and formatted text](assets/demo.png) -->Features
- Infinite canvas: write in all directions, pan independently of selection, and zoom around your cursor.
- Drawing tools: pen, highlighter, stroke eraser, ink colors, and adjustable stroke width.
- Shapes: lines, arrows, rectangles, ellipses, circles, triangles, and diamonds.
- Editable text: movable text boxes with 12 font choices, bold, italic, size, and color.
- Multiple selection: select, move, or delete several objects together, with undo and redo.
- Paper appearance: ruled lines, square grids, dots, or blank paper, with light, dark, and custom colors.
- Images and imports: paste images or text, import local files, or copy content from another note.
- Exports: PNG, JPEG, SVG, and editable Handnote JSON.
Installation
Manual installation
1. Download main.js, manifest.json, and styles.css from the same release or distribution.
2. Open your vault's .obsidian/plugins/ directory.
3. Create a plugin folder named after the id in manifest.json and place the three files inside it.
4. Restart Obsidian.
5. Open Settings → Community plugins, allow community plugins if needed, and enable Handnote.
To update, replace the plugin files with the new version and disable/re-enable the plugin.
Quick start
1. Open a Markdown note and place your cursor where you want to add a canvas.
2. Run Insert handwriting board from the Command palette, or use the editor's right-click menu.
3. Switch to Live Preview or Reading view to interact with the canvas.
4. Choose a drawing tool, a shape, or Text and start working.
Drawing changes save back to the note automatically. Use Save to request a save, Expand for a larger editor, and Fit to bring the drawing into view.

To create a separate handwriting note, run New handwriting page from the Command palette.
Canvas controls
Action	Control
Draw, highlight, or create a shape	Choose a tool and drag with the left mouse button.
Select an object	Choose Pointer and click the object.
Select several objects	With Pointer, drag a selection rectangle from empty paper.
Add or remove an object from the selection	Shift-click with Pointer.
Move the selected group	Drag one of its selected objects.
Clear the selection	Click empty paper with Pointer.
Delete the selection	Press Delete or Backspace while the canvas has focus.
Pan the canvas	Hold the right mouse button and drag, with any tool. Middle-button dragging also works.
Scroll across the canvas	Use the mouse wheel or trackpad scroll.
Zoom around the cursor	Hold Ctrl/Cmd and scroll, or use the zoom controls.


Left-button Pointer gestures select or move objects. Right-button dragging moves the view while preserving the selection.

The eraser removes entire ink or shape strokes. Remove text and images by selecting them and pressing Delete.
Text
Choose Text and click empty paper to create a text box. Type or paste text, choose a font and formatting, then click outside to finish. There is no separate Save or Cancel button in the text editor.
- Move: drag an existing text object with Pointer or Text. While editing, drag its border; dropping it finishes the edit and selects the text.
- Resize: drag the text box's resize handle to change its wrapping width.
- Edit again: double-click the text.
- Delete: select the text object and press Delete. Inside the text editor, Delete edits characters normally.
Font choices: Default, Arial, Calibri, Segoe UI, Verdana, Tahoma, Trebuchet MS, Georgia, Times New Roman, Consolas, Courier New, and Comic Sans MS.

Fonts use your device's installed fonts, with fallback font stacks. Font family, size, bold, italic, and color apply to the whole text box.
Keyboard shortcuts
Canvas shortcuts require focus on the canvas. Text formatting shortcuts apply inside the text editor.
Shortcut	Action
Ctrl/Cmd+Z	Undo a canvas operation.
Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y	Redo a canvas operation.
Delete / Backspace	Delete selected objects outside text input.
Ctrl/Cmd+Plus / Minus	Zoom in or out.
Ctrl/Cmd+0	Fit the drawing into view.
Ctrl/Cmd+B	Toggle bold while editing text.
Ctrl/Cmd+I	Toggle italic while editing text.
Ctrl/Cmd+Enter	Finish editing text.
Esc	Cancel an active canvas drag or finish text editing.


Paper and colors
Click Paper to open its options. The menu does not open on hover. Click Paper again, click outside, or press Esc while the menu has focus to close it.

Choose the paper pattern and grid spacing, then select light, dark, or custom colors. Paper settings do not change Obsidian's global theme.

Grid settings are saved with the drawing. Appearance preferences are remembered on the current device.
Import and export
Import → From computer accepts supported images, plain text, Markdown, and Handnote JSON. Import → From another note copies text, a Handnote drawing, or supported embedded images from another note in the same vault.

Imports create independent copies without changing the source note or file. You can also paste text and supported images directly into the focused canvas.
Format	Use
PNG	Share a raster image.
JPEG	Share a raster image in JPEG format.
SVG	Share a vector drawing with text. Font rendering can vary between devices.
JSON	Keep an editable drawing that can be imported into Handnote.


Choose a format and click Export. Image and SVG exports frame the drawing's content, including objects outside the original paper coordinates.
Data and privacy
- Drawing storage: drawings are embedded in Markdown notes as JSON inside a windie-ink fenced block.
- Images: imported images are embedded in the drawing data, so image-heavy drawings increase note size.
- Local operation: no account, API key, or external service is required.
- Device-local state: preferences, camera position, in-progress text, and recovery drafts use local app storage and do not travel with the Markdown note.
- History: undo/redo is kept in memory and may reset after a reload or external note change.
If Handnote is disabled, the stored drawing data remains in the note, but interactive editing is unavailable. Export an image or SVG to share with people who do not use the plugin. Keep normal vault backups for long-term recovery.
Compatibility and limits
- Designed for desktop use with a mouse and keyboard. Touch-only drawing is not supported in this build.
- Graphical editing is available in Live Preview and Reading view. Source mode shows the stored drawing block.
- The canvas has no fixed paper edge. Zoom is currently limited to 1%–1600%.
- Text formatting applies to an entire text box, rather than individual words.
- Large drawings and embedded images can affect performance. Raster exports reduce resolution when necessary to stay within their size limits.
Feedback and bug reports
Open an issue in this repository with your Obsidian version, operating system, steps to reproduce, and expected versus actual behavior. A small example drawing or screenshot can help explain the problem.
License
See LICENSE for this project's license terms.
