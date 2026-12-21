import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import {
    assignPlanRole,
    buildPlanHandoffPrompt,
    clearPlanOrchestratorCache,
    collectProviderQuotaStandings,
    createPlanScaffold,
    linkPlanSession,
    nextFreePlanId,
    parsePlanMarkdown,
    recommendProviderByQuota,
    redactRoadmapPlansForPrivacy,
    resolvePlanFilePath,
    resolvePlansConfig,
    resolvePlansDir,
    scanRoadmapPlans,
    togglePlanCheckbox,
    updatePlanStatus,
} from '../src/providers/plan-orchestrator';
import { buildPlansOrchestratorSection } from '../src/webview-plans-section';
import { sessionsView } from '../src/webview-sessions-view';
import type { SessionsSource } from '../src/webview-sessions-data';
import { CANONICAL_TABS, ROUTE_MAP } from '../src/core/tab-routes';

const tmpDirs: string[] = [];

function makeTmpDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-plans-test-'));
    tmpDirs.push(dir);
    return dir;
}

afterEach(() => {
    clearPlanOrchestratorCache();
    while (tmpDirs.length > 0) {
        const d = tmpDirs.pop()!;
        try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* ignore */ }
    }
});

describe('plan-orchestrator core', () => {
    it('prevents path traversal in resolvePlansDir and defaults to .agents/plans', () => {
        const ws = makeTmpDir();
        expect(resolvePlansDir(ws)).toBe(path.join(ws, '.agents', 'plans'));
        expect(resolvePlansDir(ws, '../../etc')).toBe(path.join(ws, '.agents', 'plans'));
        expect(resolvePlansDir(ws, '.')).toBe(path.join(ws, '.agents', 'plans'));
        expect(resolvePlansDir(ws, ws)).toBe(path.join(ws, '.agents', 'plans'));
        expect(resolvePlansDir(ws, 'docs/my-plans')).toBe(path.join(ws, 'docs', 'my-plans'));
    });

    it('parses frontmatter, checklist, acceptance criteria, review notes, and linked sessions', () => {
        const ws = makeTmpDir();
        const fp = path.join(ws, '.agents', 'plans', '01-auth.md');
        const md = [
            '---',
            'id: 01-auth',
            'title: Token refresh guard',
            'status: changes_requested',
            'parent_id: roadmap-core',
            'planner: claude-code',
            'implementer: antigravity',
            'reviewer: codex',
            'round: 1',
            'max_rounds: 3',
            'depends_on: [00-setup]',
            'sessions:',
            '  planner: claude:abc123',
            '  implementer: s:0123456789abcdef01234567',
            'target_files:',
            '  - src/auth.ts',
            'verify_commands:',
            '  - npm run typecheck',
            '---',
            '',
            '## Goal',
            'Prevent parallel refresh calls.',
            '',
            '## Checklist',
            '- [x] Add mutex',
            '- [ ] Add tests',
            '',
            '## Acceptance Criteria',
            '- Single refresh call on parallel 401',
            '',
            '## Review Notes',
            '- [ ] [blocking] (codex) Missing AbortSignal cleanup',
            '- [x] [minor] (codex) Rename helper',
            '',
        ].join('\n');

        const doc = parsePlanMarkdown(md, { filePath: fp, workspaceRoot: ws });
        expect(doc.id).toBe('01-auth');
        expect(doc.status).toBe('changes_requested');
        expect(doc.parentId).toBe('roadmap-core');
        expect(doc.planner).toBe('claude-code');
        expect(doc.implementer).toBe('antigravity');
        expect(doc.reviewer).toBe('codex');
        expect(doc.dependsOn).toEqual(['00-setup']);
        expect(doc.linkedSessions.planner).toBe('claude:abc123');
        expect(doc.doneCount).toBe(1);
        expect(doc.totalCount).toBe(2);
        expect(doc.openReviewCount).toBe(1);
        expect(doc.blockingReviewCount).toBe(1);
        expect(doc.isMaxRoundsReached).toBe(false);
    });

    it('creates scaffold, updates status (bumping round on review -> changes_requested), toggles checkboxes, links sessions, and blocks outside writes', () => {
        const ws = makeTmpDir();
        const plansDir = resolvePlansDir(ws);
        const created = createPlanScaffold(plansDir, {
            id: '01-parent',
            title: 'Parent task',
            initRoadmap: true,
        });
        expect(created.ok).toBe(true);
        expect(created.roadmapPath).toBeTruthy();

        const child = createPlanScaffold(plansDir, {
            id: '02-child',
            title: 'Child task',
            parentId: '01-parent',
            initRoadmap: false,
        });
        expect(child.ok).toBe(true);

        const outsideRes = updatePlanStatus(path.join(ws, 'outside.md'), plansDir, 'done');
        expect(outsideRes.ok).toBe(false);

        const r1 = updatePlanStatus(child.planPath, plansDir, 'review', { workspaceRoot: ws });
        expect(r1.ok).toBe(true);
        expect(r1.plan?.round).toBe(0);

        const r2 = updatePlanStatus(child.planPath, plansDir, 'changes_requested', { workspaceRoot: ws });
        expect(r2.ok).toBe(true);
        expect(r2.plan?.round).toBe(1);

        const r3 = assignPlanRole(child.planPath, plansDir, 'implementer', 'codex', { workspaceRoot: ws });
        expect(r3.plan?.implementer).toBe('codex');

        const r4 = linkPlanSession(child.planPath, plansDir, 'reviewer', 'claude:sess-1', { workspaceRoot: ws });
        expect(r4.plan?.linkedSessions.reviewer).toBe('claude:sess-1');

        const cbLine = r4.plan!.checklist[0].line;
        const r5 = togglePlanCheckbox(child.planPath, plansDir, cbLine, true, { workspaceRoot: ws });
        expect(r5.ok).toBe(true);
        expect(r5.plan?.doneCount).toBe(1);

        const snap = scanRoadmapPlans(ws);
        expect(snap.exists).toBe(true);
        expect(snap.plans).toHaveLength(2);
        expect(snap.childrenByParentId['01-parent']).toEqual(['02-child']);
        expect(snap.plansBySessionId['claude:sess-1']).toEqual(['02-child']);
    });

    it('recommends provider by tightest remaining 5h/7d quota window', () => {
        const standings = collectProviderQuotaStandings({
            externalProviders: {
                claudeCode: {
                    quota: {
                        provider: 'claude-code',
                        label: 'Claude Code',
                        fiveHour: { usedPercent: 85, remainingPercent: 15, resetAtMs: null, windowMinutes: 300 },
                        weekly: { usedPercent: 30, remainingPercent: 70, resetAtMs: null, windowMinutes: 10080 },
                        source: 'live',
                        updatedAtMs: 1000,
                    },
                },
                codex: {
                    quota: {
                        provider: 'codex',
                        label: 'Codex',
                        fiveHour: { usedPercent: 20, remainingPercent: 80, resetAtMs: null, windowMinutes: 300 },
                        weekly: { usedPercent: 25, remainingPercent: 75, resetAtMs: null, windowMinutes: 10080 },
                        source: 'jsonl',
                        updatedAtMs: 1000,
                    },
                },
            } as unknown as Parameters<typeof collectProviderQuotaStandings>[0]['externalProviders'],
            quotaSummary: {
                groups: [{
                    displayName: 'Gemini',
                    fiveHour: { bucketId: 'g-5h', window: '5h', displayName: '5h', remainingFraction: 0.5, resetTime: null, resetAt: null },
                    weekly: { bucketId: 'g-7d', window: 'weekly', displayName: '7d', remainingFraction: 0.6, resetTime: null, resetAt: null },
                    buckets: [],
                }],
            },
        });

        const recs = recommendProviderByQuota('implementer', standings);
        expect(recs[0].provider).toBe('codex');
        expect(recs[0].recommended).toBe(true);
        expect(recs[0].effectiveRemainingPct).toBe(75);
    });

    it('builds all 4 handoff prompt modes, warns at maxRounds, and redacts secrets', () => {
        const ws = makeTmpDir();
        const plan = parsePlanMarkdown([
            '---',
            'id: 03-sec',
            'title: Security fix <script>alert(1)</script>',
            'status: changes_requested',
            'round: 3',
            'max_rounds: 3',
            '---',
            '## Goal',
            'Rotate token sk-1234567890abcdefghijklmnop safely.',
            '## Checklist',
            '- [ ] Remove hardcoded secret',
            '## Review Notes',
            '- [ ] [blocking] (codex) Secret still present in log',
        ].join('\n'), { filePath: path.join(ws, '.agents', 'plans', '03-sec.md'), workspaceRoot: ws });

        const planMode = buildPlanHandoffPrompt(null, 'plan', { userGoal: 'Build feature X' });
        expect(planMode.prompt).toContain('.agents/plans/roadmap.md');

        const implMode = buildPlanHandoffPrompt(plan, 'implement');
        expect(implMode.prompt).toContain('Remove hardcoded secret');
        expect(implMode.prompt).not.toContain('sk-1234567890abcdefghijklmnop');
        expect(implMode.prompt).toContain('[REDACTED]');

        const revMode = buildPlanHandoffPrompt(plan, 'review', { gitDiffStat: 'src/a.ts | 5 ++---' });
        expect(revMode.prompt).toContain('src/a.ts | 5 ++---');
        expect(revMode.targetProvider).toBe('codex');

        const fixMode = buildPlanHandoffPrompt(plan, 'fix');
        expect(fixMode.maxRoundsWarning).toBe(true);
        expect(fixMode.prompt).toContain('Secret still present in log');
    });

    it('renders escaped Plans UI and modernized Sessions badges/hotlinks while preserving 7 tabs and 62 routes', () => {
        expect(CANONICAL_TABS).toHaveLength(7);
        expect(Object.keys(ROUTE_MAP)).toHaveLength(62);

        const ws = makeTmpDir();
        createPlanScaffold(resolvePlansDir(ws), {
            id: '01-xss',
            title: '<script>alert(1)</script>',
            initRoadmap: true,
        });
        const snap = scanRoadmapPlans(ws);
        const html = buildPlansOrchestratorSection({ roadmapPlans: snap });
        expect(html).not.toContain('<script>alert(1)</script>');
        expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
        expect(html).toContain('plans-orchestrator-section');

        const source: SessionsSource = {
            language: 'en',
            today: Date.UTC(2026, 11, 19),
            items: [
                {
                    key: 's:aaaaaaaaaaaaaaaaaaaaaaaa',
                    title: 'Planner Chat',
                    project: 'demo',
                    workspace: 'w:1',
                    attributed: true,
                    provider: 'claude-code',
                    taskStatus: 'review',
                    childKeys: ['s:bbbbbbbbbbbbbbbbbbbbbbbb'],
                    linkedPlanIds: ['01-xss'],
                    updated: Date.UTC(2026, 11, 19, 10, 0),
                    model: 'claude-opus-5-5',
                    current: true,
                    running: false,
                    here: true,
                    repo: true,
                    saved: true,
                    calls: [],
                },
                {
                    key: 's:bbbbbbbbbbbbbbbbbbbbbbbb',
                    title: 'Worker Chat',
                    project: 'demo',
                    workspace: 'w:1',
                    attributed: true,
                    parent: 's:aaaaaaaaaaaaaaaaaaaaaaaa',
                    provider: 'antigravity',
                    taskStatus: 'in_progress',
                    updated: Date.UTC(2026, 11, 19, 10, 5),
                    model: 'gemini-4',
                    current: false,
                    running: true,
                    here: true,
                    repo: true,
                    saved: false,
                    calls: [],
                },
            ],
        };
        const view = sessionsView(source);
        const parentRowHtml = view.line({ item: source.items[0], calls: [], last: source.items[0].updated, totals: { requests: 0, tokens: null, input: null, output: null, cost: null, priced: 0, cacheRead: null, cacheBase: 0, focus: null } });
        const parentLinksHtml = view.hotlinks({ item: source.items[0], calls: [], last: source.items[0].updated, totals: { requests: 0, tokens: null, input: null, output: null, cost: null, priced: 0, cacheRead: null, cacheBase: 0, focus: null } });
        expect(parentRowHtml).toContain('data-provider="claude-code"');
        expect(parentRowHtml).toContain('data-task-status="review"');
        expect(parentLinksHtml).toContain('data-sx-open="s:bbbbbbbbbbbbbbbbbbbbbbbb"');
        expect(parentLinksHtml).toContain('data-plan-focus="01-xss"');

        const childLinksHtml = view.hotlinks({ item: source.items[1], calls: [], last: source.items[1].updated, totals: { requests: 0, tokens: null, input: null, output: null, cost: null, priced: 0, cacheRead: null, cacheBase: 0, focus: null } });
        expect(childLinksHtml).toContain('data-sx-open="s:aaaaaaaaaaaaaaaaaaaaaaaa"');
    });

    it('preserves inline and block sessions across status/role/session patches and uses block YAML in planner prompt', () => {
        const ws = makeTmpDir();
        const plansDir = resolvePlansDir(ws);
        fs.mkdirSync(plansDir, { recursive: true });
        const fp = path.join(plansDir, '01-inline.md');
        const inlineMd = [
            '---',
            'id: 01-inline',
            'title: Inline sessions test',
            'status: todo',
            'planner: claude-code',
            'implementer: antigravity',
            'reviewer: codex',
            'sessions: { planner: "claude:abc-1", implementer: def-2 }',
            '---',
            '## Checklist',
            '- [ ] First item',
            '',
        ].join('\n');
        fs.writeFileSync(fp, inlineMd, 'utf8');

        const parsed = parsePlanMarkdown(inlineMd, { filePath: fp, workspaceRoot: ws });
        expect(parsed.linkedSessions).toEqual({ planner: 'claude:abc-1', implementer: 'def-2' });

        const s1 = updatePlanStatus(fp, plansDir, 'in_progress', { workspaceRoot: ws });
        expect(s1.ok).toBe(true);
        expect(s1.plan?.linkedSessions).toEqual({ planner: 'claude:abc-1', implementer: 'def-2' });

        const s2 = assignPlanRole(fp, plansDir, 'reviewer', 'claude-code', { workspaceRoot: ws });
        expect(s2.ok).toBe(true);
        expect(s2.plan?.linkedSessions).toEqual({ planner: 'claude:abc-1', implementer: 'def-2' });

        // linkPlanSession converts inline map to block form while preserving existing roles
        const s3 = linkPlanSession(fp, plansDir, 'reviewer', 'codex:rev-3', { workspaceRoot: ws });
        expect(s3.ok).toBe(true);
        expect(s3.plan?.linkedSessions).toEqual({
            planner: 'claude:abc-1',
            implementer: 'def-2',
            reviewer: 'codex:rev-3',
        });
        const rawAfterLink = fs.readFileSync(fp, 'utf8');
        expect(rawAfterLink).toContain('sessions:\n  planner: claude:abc-1\n  implementer: def-2\n  reviewer: codex:rev-3');

        // Block form remains intact across status updates (round-trip)
        const s4 = updatePlanStatus(fp, plansDir, 'review', { workspaceRoot: ws });
        expect(s4.ok).toBe(true);
        const reparsed = parsePlanMarkdown(fs.readFileSync(fp, 'utf8'), { filePath: fp, workspaceRoot: ws });
        expect(reparsed.linkedSessions).toEqual({
            planner: 'claude:abc-1',
            implementer: 'def-2',
            reviewer: 'codex:rev-3',
        });

        const prompt = buildPlanHandoffPrompt(null, 'plan', { userGoal: 'Check format' }).prompt;
        expect(prompt).toContain('```yaml\nsessions:\n  planner: <id>\n  implementer: <id>\n  reviewer: <id>\n```');
        expect(prompt).not.toContain('sessions: { planner, implementer, reviewer }');
    });

    it('guards checkbox toggles by expectedText and rejects stale mtimeMs without overwriting', () => {
        const ws = makeTmpDir();
        const plansDir = resolvePlansDir(ws);
        const created = createPlanScaffold(plansDir, { id: '01-race', title: 'Race test' });
        expect(created.ok).toBe(true);

        const initial = scanRoadmapPlans(ws).plans[0];
        const originalItem = initial.checklist[1];

        // Shift lines by inserting a new checklist item above
        const raw = fs.readFileSync(created.planPath, 'utf8');
        const shifted = raw.replace('## Checklist\n', '## Checklist\n- [ ] Newly inserted item\n');
        fs.writeFileSync(created.planPath, shifted, 'utf8');
        const shiftedMtime = fs.statSync(created.planPath).mtimeMs;

        // Using the old line number + expectedText toggles the right item by text
        const toggled = togglePlanCheckbox(created.planPath, plansDir, originalItem.line, true, {
            workspaceRoot: ws,
            expectedText: originalItem.text,
            expectedMtimeMs: shiftedMtime,
        });
        expect(toggled.ok).toBe(true);
        expect(toggled.plan?.checklist.find(c => c.text === originalItem.text)?.checked).toBe(true);
        expect(toggled.plan?.checklist[0].checked).toBe(false);

        // Stale mtimeMs rejects mutations and leaves file untouched
        const before = fs.readFileSync(created.planPath, 'utf8');
        const staleMtime = 1000;
        expect(updatePlanStatus(created.planPath, plansDir, 'done', { workspaceRoot: ws, expectedMtimeMs: staleMtime }).stale).toBe(true);
        expect(assignPlanRole(created.planPath, plansDir, 'reviewer', 'claude-code', { workspaceRoot: ws, expectedMtimeMs: staleMtime }).stale).toBe(true);
        expect(linkPlanSession(created.planPath, plansDir, 'planner', 'claude:new', { workspaceRoot: ws, expectedMtimeMs: staleMtime }).stale).toBe(true);
        expect(togglePlanCheckbox(created.planPath, plansDir, originalItem.line, false, { workspaceRoot: ws, expectedMtimeMs: staleMtime }).stale).toBe(true);
        expect(fs.readFileSync(created.planPath, 'utf8')).toBe(before);

        // Duplicate checkbox text returns stale: true
        const dupRaw = before.replace('## Checklist\n', '## Checklist\n- [ ] Dup task\n- [ ] Dup task\n');
        fs.writeFileSync(created.planPath, dupRaw, 'utf8');
        const dupRes = togglePlanCheckbox(created.planPath, plansDir, 1, true, {
            workspaceRoot: ws,
            expectedText: 'Dup task',
        });
        expect(dupRes.ok).toBe(false);
        expect(dupRes.stale).toBe(true);
        expect(fs.readFileSync(created.planPath, 'utf8')).toBe(dupRaw);
    });

    it('unifies plans config, displays custom relative plansDir, and avoids ID collisions in nextFreePlanId', () => {
        const ws = makeTmpDir();
        const cfgMap: Record<string, unknown> = {
            'plans.dir': 'docs/plans',
            'plans.defaultReviewer': 'claude-code',
            'plans.cliRunnerEnabled': true,
        };
        const cfg = resolvePlansConfig(
            { plansDir: '', planDefaultReviewer: 'codex', planCliRunnerEnabled: false },
            { get: <T>(k: string, d: T) => (k in cfgMap ? cfgMap[k] as T : d) },
        );
        expect(cfg.plansDir).toBe('docs/plans');
        expect(cfg.defaults.reviewer).toBe('claude-code');
        expect(cfg.cliRunnerEnabled).toBe(true);

        const customDir = resolvePlansDir(ws, cfg.plansDir);
        const p1 = createPlanScaffold(customDir, { id: '01-task', title: 'Task 1', defaults: cfg.defaults });
        const p3 = createPlanScaffold(customDir, { id: '03-task', title: 'Task 3', defaults: cfg.defaults, initRoadmap: false });
        expect(p1.ok && p1.created).toBe(true);
        expect(p3.ok && p3.created).toBe(true);
        expect(nextFreePlanId(customDir, 'task')).toBe('04-task');

        // Explicit existing ID returns error and does not modify file
        const before = fs.readFileSync(p3.planPath, 'utf8');
        const dup = createPlanScaffold(customDir, { id: '03-task', title: 'Should fail' });
        expect(dup.ok).toBe(false);
        expect(dup.created).toBe(false);
        expect(dup.error).toMatch(/already exists/i);
        expect(fs.readFileSync(p3.planPath, 'utf8')).toBe(before);

        const snap = scanRoadmapPlans(ws, { plansDir: cfg.plansDir, defaults: cfg.defaults });
        expect(snap.plans[0].reviewer).toBe('claude-code');
        const html = buildPlansOrchestratorSection({ roadmapPlans: snap, privacyMasked: false });
        expect(html).toContain('docs/plans');
        expect(html).not.toContain('data-plan-path=');
        expect(html).not.toContain(customDir);
    });

    it('masks plan content and omits absolute paths under privacy shield and resolves plan files safely', () => {
        const ws = makeTmpDir();
        const plansDir = resolvePlansDir(ws);
        fs.mkdirSync(plansDir, { recursive: true });
        const fp = path.join(plansDir, '01-secret-client.md');
        fs.writeFileSync(fp, [
            '---',
            'id: 01-secret-client',
            'title: Acme Corp Secret Launch',
            'status: changes_requested',
            'sessions:',
            '  planner: claude:real-raw-uuid',
            '  implementer: s:0123456789abcdef01234567',
            'target_files:',
            '  - src/secret.ts',
            'verify_commands:',
            '  - npm test',
            '---',
            '## Goal',
            'Confidential goal text',
            '## Checklist',
            '- [ ] Secret checklist item',
            '## Review Notes',
            '- [ ] [blocking] (alice) Secret review finding',
        ].join('\n'), 'utf8');

        const snap = scanRoadmapPlans(ws);
        const redacted = redactRoadmapPlansForPrivacy(snap)!;
        expect(redacted.workspaceRoot).toBe('');
        expect(redacted.plans[0].filePath).toBe('');
        expect(redacted.plans[0].title).toBe('Plan 1');
        expect(redacted.plans[0].goal).toBe('');
        expect(redacted.plans[0].checklist[0].text).toBe('Item 1');
        expect(redacted.plans[0].reviewNotes[0].text).toBe('Note 1');
        expect(redacted.plans[0].reviewNotes[0].author).toBe('reviewer');
        expect(redacted.plans[0].linkedSessions.planner).toBeUndefined();
        expect(redacted.plans[0].linkedSessions.implementer).toBe('s:0123456789abcdef01234567');
        expect(redacted.plans[0].id).toBe('plan-1');
        expect(redacted.plansBySessionId['s:0123456789abcdef01234567']).toEqual(['plan-1']);
        const redactedJson = JSON.stringify(redacted);
        expect(redactedJson).not.toContain('01-secret-client');
        expect(redactedJson).not.toContain('Acme Corp Secret Launch');
        expect(redactedJson).not.toContain('claude:real-raw-uuid');
        // A masked render of the already-redacted snapshot keeps the same DOM aliases.
        expect(buildPlansOrchestratorSection({ roadmapPlans: redacted, privacyMasked: true })).toContain('data-plan-id="plan-1"');

        const maskedHtml = buildPlansOrchestratorSection({ roadmapPlans: snap, privacyMasked: true });
        expect(maskedHtml).not.toContain('Acme Corp Secret Launch');
        expect(maskedHtml).not.toContain('01-secret-client');
        expect(maskedHtml).not.toContain('Secret checklist item');
        expect(maskedHtml).not.toContain('Secret review finding');
        expect(maskedHtml).not.toContain('alice');
        expect(maskedHtml).not.toContain('data-plan-path');
        expect(maskedHtml).not.toContain(ws);
        expect(maskedHtml).toContain('Plan 1');
        expect(maskedHtml).toContain('data-plan-id="plan-1"');
        expect(maskedHtml).toContain('Item 1');
        expect(maskedHtml).toContain('Note 1');

        expect(resolvePlanFilePath(plansDir, snap, { planId: '01-secret-client' })).toBe(fp);
        expect(resolvePlanFilePath(plansDir, snap, { relPath: '../../etc/passwd' })).toBe('');
    });
});
