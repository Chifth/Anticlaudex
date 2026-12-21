import {
    defaultPaletteProfile, exportPaletteFile, mutatePalette, palettePresets, paletteView,
    parsePaletteFile, parsePaletteProfile,
    type PaletteDraft, type PaletteItem, type PaletteMode, type PaletteMutation, type PalettePreset,
    type PaletteProfile, type PaletteRole, type PaletteView,
} from '../../core/palette-profile';
import { contrastRatio, rawPalette, resolveThemePalette } from '../../core/palette-resolver';
import {
    bands, chip, currentMode, element, modes, periods, projected, row, sample, scenes,
    type Period, type Scene,
} from './palette-editor-preview';

type Choice = PalettePreset | PaletteItem;
type Options = {
    send(message: { type: 'palette'; requestId: string; expectedRev?: number; change?: PaletteMutation }): void;
    preview(draft: PaletteDraft | null): void;
    download(json: string): boolean;
};

const roles = {
    highlight: 'Main reading', accent: 'Action', soft: 'Selection', focus: 'Focus',
    meter: 'Context used', short: '5 h quota', week: 'Weekly quota', track: 'Track',
    ring: 'HUD ring', inner: 'Inner ring', outer: 'Outer ring',
    bar: 'Bar', selected: 'Selected bar',
    c1: 'Rules & skills', c2: 'Tools & results', c3: 'System prompt',
    c4: 'Replies & thinking', c5: 'Subagents', c6: 'Plugins & external tools',
    c0: 'Other', stripe: 'Hatching',
    ink: 'Body text', sub: 'Secondary text', muted: 'Muted text',
    bg: 'Background', paper: 'Surface', pane: 'Details', line: 'Divider',
} satisfies Partial<Record<PaletteRole, string>>;
type Role = keyof typeof roles;
const dataRoles: Role[] = ['accent', 'highlight', 'meter', 'short', 'week', 'bar', 'selected', 'ring', 'inner', 'outer', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6'];
const groups = [...new Set(palettePresets.map(p => p.group))];
const roleGroups: Partial<Record<Role, string>> = {
    highlight: 'Readings & actions', meter: 'Usage & quotas', ring: 'Rings',
    bar: 'Requests', c1: 'Context mix', ink: 'Text & surfaces',
};
const custom = 'My palettes';
const saveAs = 'Save a copy';
const apply = 'Apply';
const cancel = 'Cancel';
const discard = 'Discard';
const saveApply = 'Save & apply';
const invalid = 'Check name, duplicates or capacity.';
const failed = 'No confirmation. Draft kept.';
const conflict = 'Changed elsewhere. Refresh to save a copy.';
const draftOf = (p: Choice): PaletteDraft => 'no' in p ? { base: p.id, light: {}, dark: {} }
    : { base: p.base, light: { ...p.light }, dark: { ...p.dark } };
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join('');

export function createPaletteEditor(options: Options) {
    let view = paletteView(defaultPaletteProfile());
    let profile: PaletteProfile | undefined;
    let source: Choice = palettePresets.find(p => p.id === view.base)!;
    let draft = draftOf(source);
    let open = false, advanced = false, listOpen = true, exchange = false, stale = false;
    let side = currentMode(), role: Role = 'meter', other: Role = 'short';
    let scene: Scene = 'meter', period: Period = 'short';
    let simulation: 'auto' | PaletteMode = 'auto';
    let family = '', query = '', message = '', error = '', partial = '';
    let invalidHex = false, importing = false, disposed = false;
    let undo: { draft: PaletteDraft; side: PaletteMode; role: Role }[] = [];
    let pending: { requestId: string; change?: PaletteMutation; expected?: PaletteProfile; timer: number } | undefined;
    let trigger: HTMLElement | undefined;
    let prompt: { title: string; confirm: string; value?: string; run(name: string): void; back?: HTMLElement } | undefined;
    let root: HTMLElement | null = null;
    let colorFrame: number | undefined;
    let paint = (_controlsOnly = false) => {};
    let refreshList = () => {};
    let focus = (_id: string) => {};
    const find = (id: string, library = profile) => palettePresets.find(p => p.id === id) ?? library?.items.find(p => p.id === id);
    const group = (p: Choice) => 'no' in p ? p.group : 'mine';
    const label = (p?: Choice) => !p ? custom : 'no' in p ? String(p.no).padStart(2, '0') + ' ' +
        p.name : p.name;
    const modified = () => {
        if (!source.id || invalidHex) { return true; }
        const initial = draftOf(source);
        return (Object.keys(roles) as Role[]).some(k =>
            draft.light[k] !== initial.light[k] || draft.dark[k] !== initial.dark[k]);
    };
    // Only the loaded library is a baseline for local edits. A newer projection
    // can arrive before the first read or overtake an automatic refresh.
    const previewing = () => !!profile && (modified() || source.id !== profile.activeId);
    const busy = () => !!pending || importing;

    function cancelColorFrame(): void {
        if (colorFrame !== undefined) { cancelAnimationFrame(colorFrame); colorFrame = undefined; }
    }
    function load(p: Choice): void {
        cancelColorFrame();
        source = p;
        draft = draftOf(p);
        family = group(p);
        query = partial = message = error = '';
        invalidHex = exchange = false;
        undo = [];
        prompt = undefined;
    }
    function updatePreview(): void {
        cancelColorFrame();
        options.preview(open && previewing() ? { base: draft.base, light: { ...draft.light }, dark: { ...draft.dark } } : null);
    }
    function repaint(): void {
        updatePreview();
        paint();
    }
    function restore(): void {
        open = advanced = stale = false;
        listOpen = true;
        load(find(view.activeId) ?? palettePresets.find(p => p.id === view.base)!);
        options.preview(null);
        build();
        focus('toggle');
    }
    function ask(title: string, confirm: string, run: (name: string) => void, value?: string): void {
        prompt = { title, confirm, run, value, back: trigger ?? document.activeElement as HTMLElement };
        error = message = '';
        paint();
        focus(value === undefined ? 'back' : 'name');
    }
    function guard(run: () => void): void {
        if (modified()) { ask('Discard edits?', discard, run); }
        else { run(); }
    }

    function fail(reason: unknown): void {
        if (pending) { clearTimeout(pending.timer); }
        pending = undefined;
        if (reason === 'conflict' || view.rev > (profile?.rev ?? view.rev)) { stale = true; }
        error = stale ? conflict : reason === 'invalid' ? invalid : profile ? failed : 'Could not load. Retry.';
        paint();
        focus(stale || !profile ? 'reload' : prompt?.value !== undefined ? 'name' : prompt ? 'confirm' : 'apply');
    }

    function request(change?: PaletteMutation): void {
        if (busy() || disposed) { return; }
        const expected = change && profile && !stale ? mutatePalette(profile, change) : undefined;
        if (change && !expected) {
            fail(stale ? 'conflict' : 'invalid');
            return;
        }
        message = error = '';
        const requestId = key();
        pending = { requestId, change, expected, timer: window.setTimeout(() => fail('storage'), 12000) };
        paint();
        try {
            options.send({ type: 'palette', requestId, ...(change ? { expectedRev: profile!.rev, change } : {}) });
        } catch { fail('storage'); }
    }

    function receive(result: unknown, latest = view): PaletteView | undefined {
        if (!pending || !result || typeof result !== 'object') { return; }
        const { type, command, requestId, profile: data, error: reason, ok } = result as Record<string, unknown>;
        if ((type ?? command) !== 'paletteResult' || requestId !== pending.requestId) { return; }
        const next = ok !== false && reason === undefined && parsePaletteProfile(data);
        const { timer, change, expected } = pending;
        // Both profiles have canonical field and role order. Confirm the entire
        // mutation, including the active ID, before releasing the draft.
        if (!next || (expected && JSON.stringify(next) !== JSON.stringify(expected))) { fail(reason); return; }
        const projectedView = paletteView(next);
        // A hidden editor can be behind the last confirmed document revision.
        if (next.rev < latest.rev || (next.rev === latest.rev && JSON.stringify(projectedView) !== JSON.stringify(latest))) {
            fail('conflict');
            return;
        }
        const saved = change?.op === 'save' && !change.apply;
        const selected = find(saved ? change.item.id : next.activeId, next);
        if (!selected) { fail('storage'); return; }
        clearTimeout(timer);
        pending = undefined;
        const detached = !change && stale && (previewing() || prompt?.value !== undefined);
        profile = next;
        view = projectedView;
        stale = false;
        if (detached) {
            // A refresh must never turn a draft based on another revision into an overwrite.
            source = { ...draft, id: '', name: prompt?.value || source.name };
            prompt = undefined;
            message = 'Refreshed. Save the draft as a copy.';
        } else {
            load(selected);
            if (change) {
                message = change.op === 'delete' ? 'Deleted' : saved ?
                    (source.id === view.activeId ? 'Renamed' : 'Saved, not applied') : 'Applied';
                advanced = false;
                listOpen = true;
            }
        }
        error = '';
        build();
        repaint();
        if (document.body.dataset.activeTab === 'settings') {
            focus(detached ? 'save' : change ? 'selected' : 'group');
        }
        return view;
    }

    function sync(confirmed: PaletteView): void {
        if (disposed || confirmed === view || confirmed.rev < view.rev) { return; }
        const preserve = previewing() || prompt || importing;
        view = confirmed;
        if (!root || pending) { return; }
        if (open && profile && profile.rev < view.rev && !stale) {
            if (preserve) { stale = true; error = conflict; }
            else { request(); }
        }
        paint();
    }

    function choose(p: Choice): void {
        if (source.id === p.id && !modified()) { return; }
        guard(() => {
            const [groupBefore, filterBefore] = [family, query];
            load(p);
            family = groupBefore;
            query = filterBefore;
            refreshList();
            repaint();
            focus('selected');
        });
    }

    function record(): void {
        undo.push({ draft, side, role });
        if (undo.length > 48) { undo.shift(); }
        draft = { base: draft.base, light: { ...draft.light }, dark: { ...draft.dark } };
        invalidHex = false;
        message = '';
    }
    function put(k: Role, value: string | undefined, mode = side): void {
        delete draft[mode][k];
        if (value && (k === 'outer' || value !== rawPalette(draft, mode, period)[k])) { draft[mode][k] = value; }
    }
    function setColor(value: string, picking = false): void {
        if (rawPalette(draft, side, period)[role] === value) {
            if (invalidHex) { invalidHex = false; paint(); }
            return;
        }
        record();
        put(role, value);
        // Native pickers can send many values before a frame. Keep edits and
        // controls synchronous, but project only the latest draft onto the page.
        if (picking) {
            colorFrame ??= requestAnimationFrame(repaint);
            paint(true);
        } else { repaint(); }
    }

    function copy(applying: boolean, rename = false): void {
        const caption = rename ? 'Rename' : applying ? saveApply : saveAs;
        ask(caption, rename || applying ? caption : 'Save', name => {
            request({ op: 'save', item: { ...draft, id: rename ? source.id : 'u-' + key(), name }, apply: applying });
        }, rename || !source.id ? source.name : source.name.slice(0, 26) + ' copy| copy'.split(' · ')[0]);
    }
    function saveChange(applying: boolean): void {
        if (applying && !modified()) { request({ op: 'apply', id: source.id }); }
        else if ('no' in source || !source.id) { copy(applying); }
        else {
            const action = applying ? saveApply : 'Save';
            ask('Replace palette?', action, () => request({
                op: 'save', item: { ...source, ...draft }, apply: applying,
            }));
        }
    }

    async function readFile(file?: File): Promise<void> {
        if (!file || busy()) { return; }
        importing = true;
        error = message = '';
        paint();
        try {
            const imported = file.size <= 8192 && parsePaletteFile(
                new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()));
            if (!imported) { throw Error(); }
            if (disposed) { return; }
            importing = false;
            guard(() => {
                load({ ...imported, id: '' });
                advanced = true;
                listOpen = false;
                message = 'Draft imported, unsaved.';
                build();
                repaint();
                focus('role');
            });
        } catch {
            error = 'Choose one valid UTF-8 palette JSON (≤8 KiB).';
        } finally {
            importing = false;
            if (!disposed) { paint(); }
        }
    }

    function build(): void {
        if (!root || disposed) { return; }
        const host = root;
        const btn = (id: string, title: string, run: () => void, cls = '') => {
            const b = element('button', cls, title);
            b.type = 'button';
            b.dataset.pe = id;
            // A pointer click on WebKit need not focus a button.
            b.onclick = () => {
                trigger = b;
                try { run(); } finally { trigger = undefined; }
            };
            return b;
        };
        const select = (id: string, title: string, values: Record<string, string>, value: string, change: (v: string) => void) => {
            const el = element('select');
            el.dataset.pe = id;
            el.ariaLabel = title;
            let section: HTMLOptGroupElement | undefined;
            for (const [k, v] of Object.entries(values)) {
                const start = values === roles && roleGroups[k as Role];
                if (start) {
                    section = element('optgroup');
                    section.label = start;
                    el.append(section);
                }
                (section ?? el).append(new Option(v, k));
            }
            el.value = value;
            el.onchange = () => change(el.value);
            return el;
        };
        const input = (type: string, id: string, title: string) => {
            const el = element('input');
            el.type = type;
            el.autocomplete = 'off';
            el.spellcheck = false;
            el.ariaLabel = title;
            el.dataset.pe = id;
            return el;
        };
        const pressed = (b: HTMLElement, yes: boolean) => b.setAttribute('aria-pressed', String(yes));
        const expand = (b: HTMLElement, panel: HTMLElement, id: string, yes: boolean) => {
            panel.id = id;
            b.setAttribute('aria-controls', id);
            b.setAttribute('aria-expanded', String(yes));
            panel.hidden = !yes;
        };
        focus = id => {
            const el = host.querySelector<HTMLElement>(id === 'selected' ? '[role=radio][tabindex="0"]' : '[data-pe="' + id + '"]');
            el?.focus({ preventScroll: true });
            el?.scrollIntoView({ block: 'nearest' });
        };
        const status = element('div', 'pe-note');
        status.role = 'status';
        const alert = element('div', 'pe-error');
        alert.role = 'alert';
        const title = btn('toggle', 'Palette', () => {
            if (open) { guard(restore); }
            else {
                open = true;
                side = currentMode();
                scene = 'meter';
                profile = undefined;
                build();
                request();
            }
        }, 'pe-link');
        const current = element('b', 'pe-fill');
        const swatch = element('span');
        const refresh = btn('reload', 'Refresh', () => request());
        const heading = row(title, current, swatch);
        const body = element('div', 'pe-body');
        host.toggleAttribute('data-open', open);
        expand(title, body, 'paletteWorkspace', open);
        host.replaceChildren(heading, element('div', 'pe-note', 'Pick a palette to preview, then select Apply. Set light or dark separately under Theme.'), body);
        const update = () => {
            title.disabled = busy() || !!prompt;
            current.textContent = 'Applied' + ' · ' + label(profile?.rev === view.rev ? find(view.activeId) :
                palettePresets.find(p => p.id === view.activeId));
            swatch.replaceChildren(bands(rawPalette(view, 'light'), rawPalette(view, 'dark')));
            status.textContent = busy() ? 'Working…' : message;
            alert.textContent = error;
            refresh.hidden = busy() || (!stale && !!profile);
        };
        if (!open || !profile) {
            host.onkeydown = null;
            refreshList = () => {};
            body.append(status, alert, refresh);
            paint = update;
            paint();
            return;
        }

        const panel = element('div', 'pe-controls');
        const tools = element('fieldset');
        const chooser = element('div');
        const editor = element('div');
        const preview = element('div', 'pe-preview');
        const actions = element('div', 'pe-actions');
        const picked = element('b', 'pe-fill');
        const listButton = btn('choose', 'Choose', () => { listOpen = !listOpen; paint(); }, 'pe-link');
        const defaults = btn('default', '↶ Default 02', () => guard(() => {
            load(find(defaultPaletteProfile().activeId)!);
            listOpen = true;
            build();
            repaint();
            focus('selected');
        }), 'pe-link');
        const list = element('div', 'pe-list');
        list.role = 'radiogroup';
        list.ariaLabel = 'Choose a palette';
        const search = input('search', 'search', 'Search all palettes');
        search.placeholder = 'Number or name';
        search.value = query;
        const groupNames = ['Basics', 'Fresh', 'Cool', 'Warm', 'Muted', 'Vivid'];
        const groupsMenu = Object.fromEntries(groups.map((g, i) => [g, groupNames[i] + ' · ' +
            palettePresets.filter(p => p.group === g).length]));
        const filter = select('group', 'Palette group', {
            all: 'All palettes' + ' · ' + palettePresets.length, ...groupsMenu,
            mine: custom + ' · ' + profile.items.length,
        }, family, value => {
            family = value;
            query = search.value = '';
            refreshList();
        });
        const empty = row(element('span', 'pe-fill'), btn('clear', 'Clear search', () => {
            if (!query.trim()) { advanced = true; listOpen = false; paint(); focus('role'); }
            else { query = search.value = ''; refreshList(); search.focus(); }
        }, 'pe-link'));
        refreshList = () => {
            const q = query.trim().toLowerCase();
            const choices = [...palettePresets, ...profile!.items].filter(p => q ?
                [label(p), p.name, group(p), groupsMenu[group(p)], 'no' in p ? p.id : ''].some(v => v?.toLowerCase().includes(q))
                : family === 'all' ? 'no' in p : group(p) === family);
            const target = choices.find(p => p.id === source.id) ?? choices[0];
            list.replaceChildren(...choices.map(p => {
                const b = btn('pick', '', () => choose(p), 'pe-choice');
                const colors = draftOf(p);
                const checked = p.id === source.id;
                b.setAttribute('role', 'radio');
                b.dataset.paletteId = p.id;
                b.setAttribute('aria-checked', String(checked));
                b.tabIndex = p === target ? 0 : -1;
                b.append(element('span', 'pe-fill', label(p)), bands(rawPalette(colors, 'light'), rawPalette(colors, 'dark')),
                    element('span', 'pe-check', checked ? '✓' : ''));
                return b;
            }));
            empty.hidden = choices.length > 0;
            host.toggleAttribute('data-long', listOpen && choices.length > 12);
            empty.firstElementChild!.textContent = (q ? 'No matches' : 'No saved palettes');
            empty.lastElementChild!.textContent = (q ? 'Clear search' : 'Edit current');
        };
        search.oninput = () => { query = search.value; refreshList(); };
        list.onkeydown = e => {
            const buttons = Array.from(list.children) as HTMLButtonElement[];
            const index = buttons.indexOf(e.target as HTMLButtonElement);
            const step = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: 1, ArrowUp: -1, Home: -index, End: buttons.length - index - 1 };
            if (index < 0 || !Object.hasOwn(step, e.key)) { return; }
            e.preventDefault();
            buttons[(index + step[e.key as keyof typeof step] + buttons.length) % buttons.length].click();
        };
        const filters = row(filter, search);
        filters.classList.add('pe-split');
        chooser.append(filters, list, empty);
        refreshList();

        const changeSide = (next: PaletteMode) => {
            side = next;
            invalidHex = false;
            paint();
        };
        const edit = btn('edit', 'Advanced', () => {
            advanced = !advanced;
            listOpen = !advanced;
            if (!advanced) { side = currentMode(); }
            paint();
            focus(advanced ? 'role' : 'choose');
        }, 'pe-link');
        const safety = element('span', 'pe-note');
        const light = btn('light', 'Edit light', () => changeSide('light'));
        const dark = btn('dark', 'Edit dark', () => changeSide('dark'));
        const undoButton = btn('undo', '↶ Undo', () => {
            if (invalidHex) { invalidHex = false; }
            else if (undo.length) { ({ draft, side, role } = undo.pop()!); }
            repaint();
        }, 'pe-link');
        const roleMenu = select('role', 'Edit color', roles, role, value => {
            role = value as Role;
            invalidHex = false;
            paint();
        });
        roleMenu.className = 'pe-fill';
        const swap = btn('exchange', '⇄ Swap', () => {
            exchange = !exchange;
            if (exchange && role === other) { other = role === 'short' ? 'week' : 'short'; }
            paint();
            if (exchange) { focus('other'); }
        });
        const picker = input('color', 'picker', 'Pick color');
        const hex = input('text', 'hex', 'HEX value');
        hex.className = 'pe-fill';
        hex.onfocus = () => hex.scrollIntoView({ block: 'nearest' });
        hex.setAttribute('aria-describedby', 'paletteRatio');
        picker.oninput = () => setColor(picker.value.toUpperCase(), true);
        picker.onchange = () => {
            setColor(picker.value.toUpperCase());
            if (colorFrame !== undefined) { repaint(); }
        };
        hex.oninput = () => {
            partial = hex.value;
            const value = partial.trim().toUpperCase().replace(/^#?/, '#');
            if (!/^#[0-9A-F]{6}$/.test(value)) { invalidHex = true; paint(); }
            else { setColor(value); }
        };
        hex.onblur = () => { if (!invalidHex) { hex.value = rawPalette(draft, side, period)[role]; } };
        const reset = btn('one', 'Reset color', () => {
            record();
            put(role, draftOf(source)[side][role]);
            repaint();
        }, 'pe-link');
        const chips = element('div', 'pe-chips');
        chips.role = 'group';
        chips.ariaLabel = 'Suggested colors';
        for (const i of [0, 4, 9, 18, 2, 26, 10, 16, 14, 13, 20, 34]) {
            const b = btn('chip', '', () => setColor(b.value));
            b.append(chip(''));
            chips.append(b);
            b.dataset.index = String(i);
        }
        const ratio = element('div', 'pe-note');
        ratio.id = 'paletteRatio';
        ratio.role = 'status';
        const use = btn('correct', 'Use shown color', () => setColor(projected(draft, side, period).colors[role]), 'pe-link');
        const exchangeBox = element('div', 'pe-well');
        const swapMenu = select('other', 'Swap with', roles, other, value => { other = value as Role; paint(); });
        swapMenu.className = 'pe-fill';
        const pair = btn('swap', 'Swap colors', () => {
            const raw = rawPalette(draft, side, period);
            record();
            put(role, raw[other]);
            put(other, raw[role]);
            repaint();
        });
        const both = btn('both', 'Swap light & dark data colors', () => {
            const { light: a, dark: b } = draft;
            const l = rawPalette(draft, 'light', period), d = rawPalette(draft, 'dark', period);
            record();
            for (const k of dataRoles) {
                const linked = k === 'ring' || k === 'inner' || k === 'outer';
                put(k, linked ? b[k] : d[k], 'light');
                put(k, linked ? a[k] : l[k], 'dark');
            }
            repaint();
        }, 'pe-link');
        const changes = element('div', 'pe-note');
        exchangeBox.append(row(swapMenu, pair), changes, both);
        const all = btn('reset', 'Reset both', () => {
            record();
            draft = draftOf(source);
            repaint();
        }, 'pe-link');
        const hcLabel = 'High contrast preview';
        const hcMenu = select('hc', hcLabel, {
            auto: 'Follow system', light: 'Simulate light high contrast', dark: 'Simulate dark high contrast',
        }, simulation, value => {
            simulation = value === 'light' || value === 'dark' ? value : 'auto';
            paint();
        });
        const hcTitle = element('label', '', hcLabel);
        hcTitle.htmlFor = hcMenu.id = 'paletteHighContrast';
        hcMenu.setAttribute('aria-describedby', 'palettePreviewStatus');
        editor.append(row(light, dark, undoButton), row(roleMenu, swap), row(picker, hex, reset), chips,
            ratio, use, exchangeBox, row(all, element('span', 'pe-note', 'Status and alert colors are locked')),
            row(hcTitle, hcMenu));

        const rename = btn('rename', 'Rename', () => copy(false, true), 'pe-link');
        const remove = btn('delete', 'Delete', () => ask('Delete this palette?', 'Delete',
            () => request({ op: 'delete', id: source.id })), 'pe-link pe-error');
        const duplicate = btn('copy', saveAs, () => copy(false), 'pe-link');
        const save = btn('save', 'Save', () => saveChange(false), 'pe-link');
        const file = input('file', 'file', 'Import palette');
        file.hidden = true;
        file.accept = '.json,application/json';
        file.onchange = () => {
            const selected = file.files?.length === 1 ? file.files[0] : undefined;
            file.value = '';
            void readFile(selected);
        };
        const exportButton = btn('export', 'Export', () => {
            let ok = false;
            try {
                ok = options.download(exportPaletteFile({ ...draft, name: source.name, id: source.id }));
            } catch { /* host unavailable */ }
            message = ok ? 'Export requested' : '';
            error = ok ? '' : 'Export unavailable';
            paint();
        }, 'pe-link');
        const mine = element('div', 'pe-note');
        tools.append(row(listButton, picked, defaults), chooser, row(edit, safety), editor,
            row(save, duplicate, rename, remove, btn('import', 'Import', () => file.click(), 'pe-link'), file, exportButton), mine);

        const question = element('div', 'pe-well');
        const name = input('text', 'name', 'Palette name');
        name.maxLength = 32;
        name.oninput = () => {
            if (prompt) { prompt.value = name.value; }
            if (!stale) { error = ''; alert.textContent = ''; }
        };
        const closePrompt = () => {
            const back = prompt?.back;
            prompt = undefined;
            if (!stale) { error = ''; }
            paint();
            if (back?.isConnected && back !== document.body) {
                back.focus({ preventScroll: true });
                back.scrollIntoView({ block: 'nearest' });
            } else { focus('edit'); }
        };
        const back = btn('back', 'Back', closePrompt);
        const confirm = btn('confirm', '', () => prompt?.run(prompt.value ?? ''), 'pe-primary');
        name.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); confirm.click(); } };
        const caption = element('b');
        const hint = element('div', 'pe-note', '1–32 letters, numbers, spaces, _ or -');
        question.append(caption, name, hint, row(back, confirm));
        const state = element('span', 'pe-fill');
        state.role = 'status';
        const cancelButton = btn('cancel', cancel, () => guard(restore));
        const applyButton = btn('apply', apply, () => saveChange(true), 'pe-primary');
        actions.append(row(state, cancelButton, applyButton));

        const sceneMenu = select('scene', 'Context status', scenes, scene, v => { scene = v as Scene; paint(); });
        const zoom = element('dialog', 'pe-zoom');
        zoom.ariaLabel = 'Palette preview';
        const comparison = element('div', 'pe-compare');
        const close = btn('close', 'Close', () => zoom.close());
        const zoomTitle = element('b', 'pe-fill');
        zoom.append(row(zoomTitle, close), comparison);
        const enlarge = btn('zoom', 'Expand', () => {
            zoom.showModal();
            paint();
        }, 'pe-link');
        enlarge.setAttribute('aria-haspopup', 'dialog');
        const ground = element('span', 'pe-fill');
        const stage = element('div');
        const short = btn('short', periods.short, () => { period = 'short'; paint(); });
        const week = btn('week', periods.week, () => { period = 'week'; paint(); });
        const periodRow = row(element('span', 'pe-fill', 'Outer ring'), short, week);
        periodRow.classList.add('pe-period');
        const horizon = select('period', 'Outer ring', periods, period, v => { period = v as Period; paint(); });
        close.before(horizon);
        const top = row(element('b', '', 'Live preview'), ground, sceneMenu, enlarge);
        const notice = element('div', 'pe-note');
        notice.id = 'palettePreviewStatus';
        notice.dataset.pe = 'hcStatus';
        notice.role = 'status';
        preview.append(top, notice, stage, periodRow);
        panel.append(tools, question, alert, refresh, status, actions);
        body.append(preview, panel, zoom);
        host.onkeydown = e => {
            if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented || zoom.open || !open) { return; }
            e.stopPropagation();
            e.preventDefault();
            if (busy()) { return; }
            if (prompt) { closePrompt(); }
            else if (exchange) { exchange = false; paint(); focus('exchange'); }
            else if (e.target === search && query) { query = search.value = ''; refreshList(); }
            else { guard(restore); }
        };

        paint = (controlsOnly = false) => {
            if (!controlsOnly) {
                if (colorFrame !== undefined) { updatePreview(); }
                update();
            }
            tools.disabled = busy();
            tools.inert = !!prompt;
            const modifiedNow = modified(), live = source.id === view.activeId;
            const personal = 'base' in source && !!source.id;
            const raw = rawPalette(draft, side, period);
            const { colors, theme, hc, pattern } = projected(draft, side, period);
            const value = raw[role], shown = colors[role];
            const corrected = value !== shown;
            const lock = busy() || stale || invalidHex;
            picked.textContent = label(source) + (modifiedNow ? ' · ' + 'Edited' : '');
            expand(listButton, chooser, 'paletteChoices', listOpen);
            host.toggleAttribute('data-long', listOpen && list.childElementCount > 12);
            expand(edit, editor, 'paletteAdvanced', advanced);
            expand(swap, exchangeBox, 'paletteSwap', exchange);
            pressed(light, side === 'light');
            pressed(dark, side === 'dark');
            pressed(short, period === 'short');
            pressed(week, period === 'week');
            horizon.value = period;
            undoButton.disabled = !undo.length && !invalidHex;
            swapMenu.value = other;
            roleMenu.value = role;
            pair.disabled = other === role || invalidHex;
            both.disabled = invalidHex;
            changes.replaceChildren(roles[role] + ' ' + value + ' ⇄ ' + raw[other] + ' ' + roles[other]);
            picker.value = value;
            if (document.activeElement !== hex) { hex.value = invalidHex ? partial : value; }
            hex.setAttribute('aria-invalid', String(invalidHex));
            for (const el of Array.from(chips.children) as HTMLButtonElement[]) {
                const shade = palettePresets[Number(el.dataset.index)][side][role];
                el.value = shade;
                el.ariaLabel = 'Use' + ' ' + shade;
                pressed(el, shade === value);
                (el.firstChild as HTMLElement).style.backgroundColor = shade;
            }
            safety.textContent = (invalidHex ? 'Invalid HEX' : 'Auto contrast');
            const against = (['bg', 'paper', 'pane', 'soft'] as Role[]).includes(role) ? 'ink' :
                (['meter', 'short', 'week', 'ring', 'inner', 'outer'] as Role[]).includes(role) ? 'track' :
                    role === 'stripe' ? 'c0' : 'paper';
            const contrast = (p: typeof colors) => contrastRatio(p[role], p[against]).toFixed(3) + '∶1';
            ratio.replaceChildren(roles[role] + ' / ' + roles[against] + ' · ',
                'Raw' + ' ', chip(value), ' ' + value + ' ' + contrast(raw) + ' → ',
                'Shown' + ' ', chip(shown), ' ' + shown + ' ' + contrast(colors));
            if (invalidHex) { ratio.prepend('Use #RRGGBB. Last preview kept.'); }
            use.hidden = !corrected || hc || theme === 'paper' || theme === 'ink' || pattern && /^c[1-6]$/.test(role);
            use.disabled = invalidHex;
            rename.hidden = remove.hidden = !personal;
            rename.disabled = remove.disabled = lock || modifiedNow;
            remove.disabled ||= live;
            save.hidden = personal && live;
            save.disabled = lock || !modifiedNow && personal;
            save.textContent = (personal ? 'Save' : 'Save to my palettes');
            duplicate.hidden = !personal;
            duplicate.disabled = lock;
            exportButton.disabled = invalidHex;
            mine.textContent = custom + ' ' + profile!.items.length + '/32' + (personal && live ?
                ' · ' + 'Switch palettes before deleting' : '');
            question.hidden = !prompt;
            if (prompt) {
                caption.textContent = prompt.title + ' · ' + label(source);
                name.hidden = hint.hidden = prompt.value === undefined;
                if (name.value !== (prompt.value ?? '')) { name.value = prompt.value ?? ''; }
                confirm.textContent = prompt.confirm;
                confirm.disabled = busy() || stale && prompt.confirm !== discard;
                name.disabled = back.disabled = busy();
            }
            actions.hidden = !!prompt;
            cancelButton.disabled = busy();
            applyButton.disabled = lock || !previewing();
            applyButton.textContent = (modifiedNow ? saveApply : apply);
            state.textContent = (invalidHex ? 'Invalid HEX' : previewing() ? 'Preview · not applied' : 'Applied');
            if (controlsOnly) { return; }
            // Keep simulation out of draft colors, contrast correction and the document preview.
            if (!advanced) { simulation = 'auto'; }
            hcMenu.disabled = hc;
            hcMenu.value = hc ? 'auto' : simulation;
            const contrastMode = hc ? currentMode() : simulation;
            const sampleColors = !hc && contrastMode !== 'auto' ? resolveThemePalette(draft,
                contrastMode === 'dark' ? 'hc-dark' : 'hc-light', pattern, period) : colors;
            const editing = (side === 'light' ? 'Editing light draft' : 'Editing dark draft');
            const high = contrastMode !== 'auto';
            ground.textContent = high ? modes[contrastMode] : modes[side] +
                (theme === 'paper' ? ' · ' + 'Paper' : theme === 'ink' ? ' · ' + 'Ink' : '');
            const note = high
                ? (hc ? 'System high contrast' + ' · ' + modes[contrastMode]
                    : (contrastMode === 'light' ? 'Simulated light high contrast' : 'Simulated dark high contrast')) +
                    (advanced ? ' · ' + editing : '')
                : advanced && side !== currentMode() ? 'Panel' + ' ' + modes[currentMode()] + ' · ' + editing : '';
            if (notice.textContent !== note) { notice.textContent = note; }
            stage.replaceChildren(sample(sampleColors, scene, period, pattern, host.clientWidth >= 816));
            if (advanced) {
                const active = row(chip(shown), element('span', 'pe-fill', modes[side] + ' · ' + roles[role]), shown);
                stage.append(active);
            }
            if (zoom.open) {
                zoomTitle.textContent = high ? note : 'Light & dark';
                if (high) {
                    comparison.replaceChildren(sample(sampleColors, scene, period, pattern, true));
                } else {
                    comparison.replaceChildren(...(['light', 'dark'] as const).map(mode => {
                        const full = sample(projected(draft, mode, period).colors, scene, period, pattern, true);
                        full.prepend(element('b', '', modes[mode]));
                        return full;
                    }));
                }
            }
        };
        paint();
    }

    const observer = typeof MutationObserver === 'undefined' ? undefined : new MutationObserver(() => {
        if (!advanced) { side = currentMode(); }
        mount();
        paint();
    });
    let wide = false, frame = 0;
    const size = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => {
        const next = (root?.clientWidth ?? 0) >= 816;
        if (next !== wide) {
            wide = next;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => paint());
        }
    });
    function mount(): void {
        const node = document.getElementById('paletteEditor');
        if (!node || disposed) { return; }
        if (node !== root) {
            root = node;
            size?.disconnect();
            size?.observe(node);
            observer?.observe(document.body, { attributes: true, attributeFilter: ['data-acm-theme', 'data-a11y-pattern'] });
            build();
        }
    }

    return {
        mount, sync, receive,
        get hasDraft() { return open && (previewing() || !!prompt || importing || !!pending?.change); },
        dispose() {
            disposed = true;
            cancelColorFrame();
            if (pending) { clearTimeout(pending.timer); }
            pending = undefined;
            observer?.disconnect();
            size?.disconnect();
            if (frame) { cancelAnimationFrame(frame); }
            if (root) { root.onkeydown = null; root.replaceChildren(); }
            root = null;
        },
    };
}
