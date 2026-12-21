# Palettes

[English](#english) · [JSON](#json)

## English

Open **+** or **Plugins → Context Monitor** in the App, or press `Cmd+Alt+M` / `Ctrl+Alt+M` in the IDE. Go to **Settings → Appearance & Language → Palette**. The standalone page has no editor.

### Try a palette

Without saved preferences, App and IDE start with **02 Pop** on **Light**, even on a dark host. System high contrast temporarily overrides the selection.

1. Search by number or name and select a palette to preview it. Each of the **36 presets** has a light and a dark version. Check **Applied** for the current choice.
2. **Live preview** uses sample readings. Try **Warning** or **No data**. The inner ring shows context used. The outer ring shows quota used for **5 h** or **Weekly**, while the quota bars show how much is left. Use **Expand** to compare light and dark outside high contrast.
3. Choose **Apply** to switch or **Cancel** to keep your current palette. **Default 02 → Apply** restores Pop without changing the theme or deleting saved palettes. For a white background, set **Theme → Light**. For Neon, search for **35** and choose **Apply**.

Before switching languages, **Apply** any pending palette changes (**Save & apply** for edits) or choose **Cancel** to discard them.

With **Follow Antigravity**, choose **Light / Dark** or **Paper / Ink** to match the host. You can also keep one theme fixed. Paper and Ink keep their print backgrounds and adapt data colors. **Add chart patterns** uses a dedicated series palette.

**Advanced → High contrast preview** offers **Follow system**, **Simulate light high contrast** and **Simulate dark high contrast**. Simulation affects only the sample, including its expanded view. System high contrast or forced colors take priority and disable simulation. Your theme and palette return when the system override ends.

### Edit and keep a copy

Choose **Advanced → Edit light** or **Edit dark**. This selects the side to edit without changing the host theme. Pick a role, then a swatch or a `#RRGGBB` value. **Swap → Swap colors** exchanges two roles on that side. **Swap light & dark data colors** exchanges the data colors across both sides, keeping their backgrounds, text and alerts. **Undo** steps back. **Reset color** and **Reset both** return one role or both sides to the palette you opened.

**Raw → Shown** explains color changes. Auto contrast keeps text, focus outlines and charts legible against their backgrounds. Status and alert colors are locked. Where available, **Use shown color** copies the adjusted value into the draft.

| Goal | Action |
| --- | --- |
| Keep a draft without switching | Use **Save to my palettes** for a preset or import, or **Save a copy** for a custom palette. **Save** replaces an edited, inactive custom palette after confirmation. |
| Use your edits now | **Save & apply** creates a named copy or asks before replacing a custom palette. To keep the active version unchanged, save a copy. Presets are read-only. |
| Manage **My palettes** | Finish or discard edits before **Rename** or **Delete**. Apply another palette before deleting the active one. **Cancel** discards pending edits. It leaves completed saves intact. |

**Export** includes the current draft and its name. Check the name before sharing. **Import** opens an unsaved draft. If the file is rejected, check the [single-palette JSON rules](#json). If the name is taken, choose a new one when saving.

### Where changes appear

App and IDE share confirmed changes only when they use the same local state file and shards. Allow time for the other panel to refresh. The App HUD, optional CDP overlays and IDE hover charts can color their own graphics. The native IDE status item supports one foreground when the background is known and contrast is sufficient. The host controls its background. The CLI status line is independent.

If another panel saved first, choose **Refresh**, then save the draft under a new name. If confirmation is missing, keep the draft and check **Applied** and **My palettes** before retrying. An older writer or unreadable state can block saving. Preserve [backups and rollback files](../architecture.md#backup). Never overwrite state or clear history to fix a palette.

## JSON

One palette per file. Only the five fields below are included. No account, paths, sessions, usage, library IDs or other preferences are exported.

```json
{
  "v": 1,
  "name": "Ocean 01",
  "base": "neon",
  "light": { "meter": "#12618C" },
  "dark": { "meter": "#78D9FA" }
}
```

| [Format](../../src/core/palette-profile.ts) | Rule |
| --- | --- |
| UTF-8 | Up to 8 KiB, no BOM. All five fields required. No duplicate or extra keys, arrays or escapes outside the name. |
| `v` · `base` | Use the literal number `1` and a built-in ID such as `neon`. |
| `name` | 1–32 UTF-16 units. Letters, numbers, spaces, `_` and `-` only. Include a letter or number. No surrounding spaces, invisible characters, `__proto__`, `prototype` or `constructor`. |
| My palettes | Up to 32 entries and 64 KiB for the whole profile. Save under a unique name. Preset names and IDs are reserved. Case, compatibility forms and repeated spaces may count as the same name. |
| `light` · `dark` | Each object contains only overrides in `#RRGGBB`. Use `{}` to inherit. The editable keys are listed below. |

- **Text and surfaces** — `bg` `paper` `pane` `ink` `sub` `muted` `line`
- **Readings and actions** — `highlight` `accent` `soft` `focus`
- **Usage, quotas and rings** — `meter` `short` `week` `track` `ring` `inner` `outer`

`ring` and `inner` follow `meter` unless overridden. Setting `outer` overrides both quota periods.
