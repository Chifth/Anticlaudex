import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import {
    assignPlanRole,
    buildPlanHandoffPrompt,
    cleanCompletedPlans,
    clearPlanOrchestratorCache,
    collectProviderQuotaStandings,
    createPlanScaffold,
    detectAvailableProviders,
    inspectWorkspaceOnboarding,
    linkPlanSession,
    nextFreePlanId,
    parsePlanMarkdown,
    recommendProviderByQuota,
    recommendRoleSwitches,
    redactRoadmapPlansForPrivacy,
    resolveEffectiveRoleDefaults,
    resolvePlanFilePath,
    resolvePlansConfig,
    resolvePlansDir,
    scanRoadmapPlans,
    togglePlanCheckbox,
    updatePlanStatus,
    writePlanHandoffFile,
} from '../src/providers/plan-orchestrator';
import { DEFAULT_APP_SETTINGS, normalizeAppSettings } from '../src/durable-state';
import { buildPlansOrchestratorSection } from '../src/webview-plans-section';
import { buildMonitorTabsPayload } from '../src/webview-document';
import { buildDisplayMetadata, withDisplayMetadata } from '../src/core/display-identity';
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
        // Global guide/init/role buttons must stay enabled even while privacy mask is active
        expect(maskedHtml).toContain('id="plansGuideBtn" data-action="startPlanGuide">');
        expect(maskedHtml).toContain('id="plansRefreshBtn" data-action="refreshPlans" data-guide-anchor="refresh">');

        expect(resolvePlanFilePath(plansDir, snap, { planId: '01-secret-client' })).toBe(fp);
        expect(resolvePlanFilePath(plansDir, snap, { relPath: '../../etc/passwd' })).toBe('');
    });

    it('creates onboarding demo plan inspecting .agents/, AGENTS.md, duplicates, and adapts to 1-provider PC', () => {
        const ws = makeTmpDir();
        fs.writeFileSync(path.join(ws, 'AGENTS.md'), '# Unified Rules\n', 'utf8');
        fs.writeFileSync(path.join(ws, 'CLAUDE.md'), '# Duplicate\n', 'utf8');
        fs.writeFileSync(path.join(ws, 'TODO.md'), '- Fix bug\n', 'utf8');

        const check = inspectWorkspaceOnboarding(ws);
        expect(check.hasAgentsMd).toBe(true);
        expect(check.hasAgentsDir).toBe(false);
        expect(check.duplicateRuleFiles).toEqual(['CLAUDE.md']);
        expect(check.foundDocFiles).toContain('TODO.md');

        const plansDir = resolvePlansDir(ws);
        const created = createPlanScaffold(plansDir, {
            initRoadmap: true,
            workspaceRoot: ws,
            availableProviders: ['antigravity'],
        });
        expect(created.ok).toBe(true);
        const planFolderName = path.basename(path.dirname(created.planPath));
        expect(path.basename(created.planPath)).toBe('plan.md');
        expect(planFolderName).toMatch(/^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-project-onboarding$/);
        expect(fs.existsSync(path.join(plansDir, planFolderName, 'todo'))).toBe(true);
        expect(fs.existsSync(path.join(plansDir, planFolderName, 'done'))).toBe(true);
        expect(fs.existsSync(path.join(plansDir, 'execution-log.md'))).toBe(true);
        expect(fs.readFileSync(path.join(plansDir, 'roadmap.md'), 'utf8')).toContain('## Summary');

        const md = fs.readFileSync(created.planPath, 'utf8');
        expect(md).toContain('planner: antigravity');
        expect(md).toContain('implementer: antigravity');
        expect(md).toContain('reviewer: antigravity');
        expect(md).toContain('Only **1 AI provider**');
        expect(md).toContain('CLAUDE.md');
        expect(md).toContain('1 streaming worker per task');
        expect(md).toContain('<= 15%');
    });

    it('persists handoff transfer .md files in todo/, moves them to done/, updates execution-log & roadmap stats, and cleans completed plans safely', () => {
        const ws = makeTmpDir();
        const plansDir = resolvePlansDir(ws);
        const created = createPlanScaffold(plansDir, {
            initRoadmap: true,
            workspaceRoot: ws,
            availableProviders: ['claude-code', 'antigravity'],
        });
        expect(created.ok).toBe(true);
        const snap0 = scanRoadmapPlans(ws);
        const plan = snap0.plans[0];
        expect(plan.id).toMatch(/^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-project-onboarding$/);

        // Also create an active second plan that must NOT be deleted when cleaning done plans
        const activePlan = createPlanScaffold(plansDir, {
            id: '2026-12-21-04-00-keep-me',
            title: 'Keep Active Plan',
            initRoadmap: false,
            workspaceRoot: ws,
        });
        expect(activePlan.ok).toBe(true);

        const handoff = buildPlanHandoffPrompt(plan, 'continue', {
            overrideProvider: 'antigravity',
            availableProviders: ['claude-code', 'antigravity'],
            checkpointReason: 'Claude Code hit 5h limit (0% remaining)',
        });
        expect(handoff.prompt).toContain('Continue Plan (Checkpoint Transfer)');
        expect(handoff.prompt).toContain('at most **1 active streaming worker per task**');
        expect(handoff.prompt).toContain(`/todo/`);
        expect(handoff.prompt).toContain('<= 15%');

        const saved = writePlanHandoffFile(plansDir, plan, handoff, {
            workspaceRoot: ws,
            reason: 'Claude Code 5h limit hit',
            updateStatus: 'in_progress',
            nowMs: Date.UTC(2026, 11, 21, 1, 0),
        });
        expect(saved.ok).toBe(true);
        expect(saved.handoff?.relPath).toContain(`${plan.id}/todo/01-continue-antigravity.md`);
        expect(fs.existsSync(saved.handoff!.filePath)).toBe(true);

        const planRaw = fs.readFileSync(plan.filePath, 'utf8');
        expect(planRaw).toContain('## Handoff Log');
        expect(planRaw).toContain('01-continue-antigravity.md');

        const roadmapRaw = fs.readFileSync(path.join(plansDir, 'roadmap.md'), 'utf8');
        expect(roadmapRaw).toContain('`in_progress`');
        expect(roadmapRaw).toContain('## Summary');

        // Subtask file must NOT inflate top-level plans[]
        clearPlanOrchestratorCache();
        const snap1 = scanRoadmapPlans(ws);
        expect(snap1.plans).toHaveLength(2);
        const onboarding1 = snap1.plans.find(p => p.id === plan.id)!;
        expect(onboarding1.handoffs).toHaveLength(1);
        expect(onboarding1.handoffs![0].bucket).toBe('todo');

        // Completing the plan moves todo/*.md -> done/*.md and updates roadmap.md & execution-log.md
        updatePlanStatus(plan.filePath, plansDir, 'done', { workspaceRoot: ws });
        const snapDone = scanRoadmapPlans(ws);
        const onboardingDone = snapDone.plans.find(p => p.id === plan.id)!;
        expect(onboardingDone.handoffs).toHaveLength(1);
        expect(onboardingDone.handoffs![0].bucket).toBe('done');
        expect(fs.existsSync(path.join(onboardingDone.planDir!, 'done', '01-continue-antigravity.md'))).toBe(true);
        expect(fs.existsSync(path.join(onboardingDone.planDir!, 'todo', '01-continue-antigravity.md'))).toBe(false);

        const roadmapDone = fs.readFileSync(path.join(plansDir, 'roadmap.md'), 'utf8');
        expect(roadmapDone).toContain('- [x] [Project Onboarding & Checkup]');
        expect(roadmapDone).toContain('`done`');
        expect(fs.readFileSync(path.join(plansDir, 'execution-log.md'), 'utf8')).toContain('status:done');

        // UI separates Active & To Do vs Completed and renders Clean Done button
        const uiHtml = buildPlansOrchestratorSection({ roadmapPlans: snapDone });
        expect(uiHtml).toContain('To Do &amp; Active (1)');
        expect(uiHtml).toContain('Completed (1)');
        expect(uiHtml).toContain('Clean Done (1)');

        // Privacy redaction removes handoff filenames & reasons & planDir
        const redacted = redactRoadmapPlansForPrivacy(snapDone)!;
        const redactedOnboarding = redacted.plans.find(p => p.handoffs?.length)!;
        expect(redactedOnboarding.planDir).toBeNull();
        expect(redactedOnboarding.handoffs?.[0].id).toBe('handoff-1');
        expect(redactedOnboarding.handoffs?.[0].reason).toBeUndefined();
        expect(JSON.stringify(redacted)).not.toContain('01-continue-antigravity');
        expect(JSON.stringify(redacted)).not.toContain('Claude Code 5h limit hit');

        // cleanCompletedPlans deletes ONLY done plan folder, keeps active plan, roadmap.md, execution-log.md
        const cleaned = cleanCompletedPlans(plansDir, { workspaceRoot: ws });
        expect(cleaned.ok).toBe(true);
        expect(cleaned.removedCount).toBe(1);
        expect(cleaned.removedIds).toEqual([plan.id]);
        expect(fs.existsSync(onboardingDone.planDir!)).toBe(false);
        expect(fs.existsSync(activePlan.planPath)).toBe(true);
        expect(fs.existsSync(path.join(plansDir, 'roadmap.md'))).toBe(true);
        expect(fs.existsSync(path.join(plansDir, 'execution-log.md'))).toBe(true);
        expect(fs.readFileSync(path.join(plansDir, 'execution-log.md'), 'utf8')).toContain('clean-done');
    });

    it('detects available providers, adapts defaults, and recommends switches by tightest 5h/7d window', () => {
        const extSnap = {
            claudeCode: {
                available: true,
                quota: {
                    provider: 'claude-code',
                    label: 'Claude Code',
                    fiveHour: { usedPercent: 10, remainingPercent: 90, resetAtMs: null, windowMinutes: 300 },
                    weekly: { usedPercent: 99, remainingPercent: 1, resetAtMs: null, windowMinutes: 10080 },
                    source: 'live',
                    updatedAtMs: 1000,
                },
            },
            codex: {
                available: false,
                quota: null,
            },
        } as unknown as Parameters<typeof collectProviderQuotaStandings>[0]['externalProviders'];

        const avail = detectAvailableProviders({
            externalProviders: extSnap,
            enableClaudeCode: true,
            enableCodex: true,
        });
        expect(avail.available).toEqual(['antigravity', 'claude-code']);
        expect(avail.unavailable).toEqual(['codex']);

        const adapted = resolveEffectiveRoleDefaults(
            { planner: 'claude-code', implementer: 'antigravity', reviewer: 'codex' },
            avail.available,
        );
        expect(adapted.reviewer).toBe('claude-code');

        const standings = collectProviderQuotaStandings({
            externalProviders: extSnap,
            quotaSummary: {
                groups: [
                    {
                        displayName: 'Gemini',
                        fiveHour: { bucketId: 'g-5h', window: '5h', displayName: '5h', remainingFraction: 0.85, resetTime: null, resetAt: null },
                        weekly: { bucketId: 'g-7d', window: 'weekly', displayName: '7d', remainingFraction: 0.72, resetTime: null, resetAt: null },
                        buckets: [],
                    },
                    {
                        displayName: 'Claude',
                        fiveHour: { bucketId: 'c-5h', window: '5h', displayName: '5h', remainingFraction: 0.4, resetTime: null, resetAt: null },
                        weekly: { bucketId: 'c-7d', window: 'weekly', displayName: '7d', remainingFraction: 0, resetTime: null, resetAt: null },
                        buckets: [],
                    },
                ],
            },
            lowQuotaThresholdPct: 15,
        });
        const agy = standings.find(s => s.provider === 'antigravity')!;
        expect(agy.fiveHourRemainingPct).toBe(85);
        expect(agy.weeklyRemainingPct).toBe(72);
        expect(agy.isExhausted).toBe(false);
        const claude = standings.find(s => s.provider === 'claude-code')!;
        expect(claude.effectiveRemainingPct).toBe(1);
        expect(claude.bottleneckWindow).toBe('7d');
        expect(claude.isLowQuota).toBe(true);

        const switches = recommendRoleSwitches(
            { planner: 'claude-code', implementer: 'antigravity', reviewer: 'codex' },
            standings,
            { lowQuotaThresholdPct: 15 },
        );
        expect(switches.some(s => s.role === 'planner' && s.suggestedProvider === 'antigravity' && s.reason === 'low')).toBe(true);
        expect(switches.some(s => s.role === 'reviewer' && s.suggestedProvider === 'antigravity' && s.reason === 'unavailable')).toBe(true);
        expect(switches.some(s => s.role === 'implementer')).toBe(false);

        const html = buildPlansOrchestratorSection({
            roadmapPlans: null,
            standings,
            recommendations: {
                planner: recommendProviderByQuota('planner', standings),
                implementer: recommendProviderByQuota('implementer', standings),
                reviewer: recommendProviderByQuota('reviewer', standings),
            },
            defaultRoles: { planner: 'claude-code', implementer: 'antigravity', reviewer: 'codex' },
            availableProviders: avail.available,
            planGuideDismissed: false,
        });
        expect(html).toContain('plans-defaults-bar');
        expect(html).toContain('plans-role-cards');
        expect(html).toContain('data-role-card="planner"');
        expect(html).toContain('data-role-card="implementer"');
        expect(html).toContain('data-role-card="reviewer"');
        expect(html).toContain('data-action="switchPlanDefaultProvider"');
        expect(html).toContain('Switch → Gemini');
        expect(html).not.toContain('plans-switch-banner');
        expect(html).toContain('data-guide-dismissed="false"');
        expect(html).toContain('data-template="onboarding"');
        expect(html).toContain('? Guide');
        expect(html).toContain('2 AIs available');
    });

    it('defaults and normalizes planGuideDismissed in AppSettings', () => {
        expect(DEFAULT_APP_SETTINGS.planGuideDismissed).toBe(false);
        expect(normalizeAppSettings({}).planGuideDismissed).toBe(false);
        expect(normalizeAppSettings({ planGuideDismissed: true }).planGuideDismissed).toBe(true);
    });

    it('blocks duplicate folder initialization both in createPlanScaffold and in empty-state UI', () => {
        const ws = makeTmpDir();
        const plansDir = resolvePlansDir(ws);
        fs.mkdirSync(plansDir, { recursive: true });
        const snap = scanRoadmapPlans(ws);
        expect(snap.exists).toBe(true);
        expect(snap.plans).toHaveLength(0);

        const html = buildPlansOrchestratorSection({ roadmapPlans: snap });
        expect(html).toContain('data-plans-dir-exists="true"');
        expect(html).toContain('.agents/plans/ Exists');
        expect(html).toContain('disabled aria-disabled="true"');

        const dupInit = createPlanScaffold(plansDir, { initRoadmap: true, template: 'onboarding', workspaceRoot: ws });
        expect(dupInit.ok).toBe(false);
        expect(dupInit.created).toBe(false);
        expect(fs.existsSync(path.join(plansDir, '01-project-onboarding.md'))).toBe(false);
    });

    it('forwards roadmapPlans and planGuideDismissed through buildMonitorTabsPayload resolveExtras()', () => {
        const ws = makeTmpDir();
        const plansDir = resolvePlansDir(ws);
        createPlanScaffold(plansDir, {
            id: '2026-12-21-03-01-active-demo',
            title: 'Active Demo Task',
            initRoadmap: true,
            workspaceRoot: ws,
        });
        const done = createPlanScaffold(plansDir, {
            id: '2026-12-21-02-59-done-demo',
            title: 'Done Demo Task',
            initRoadmap: false,
            workspaceRoot: ws,
        });
        updatePlanStatus(done.planPath, plansDir, 'done', { workspaceRoot: ws });
        const snap = scanRoadmapPlans(ws);

        const tabs = buildMonitorTabsPayload({
            currentUsage: null,
            allTrajectories: [],
            allTrajectoryUsages: [],
            modelConfigs: [],
            privacyMasked: false,
            roadmapPlans: snap,
            planGuideDismissed: true,
        });
        expect(tabs.sessions).toContain('Active Demo Task');
        expect(tabs.sessions).toContain('Done Demo Task');
        expect(tabs.sessions).toContain('To Do &amp; Active (1)');
        expect(tabs.sessions).toContain('Completed (1)');
        expect(tabs.sessions).toContain('Clean Done (1)');
        expect(tabs.sessions).toContain('data-guide-dismissed="true"');
    });

    it('never treats YYYY-MM-DD-HH-MM folder prefixes as sequential numeric IDs (2026 != 2027-task)', () => {
        const ws = makeTmpDir();
        const plansDir = resolvePlansDir(ws);
        createPlanScaffold(plansDir, {
            id: '2026-12-21-03-01-alpha',
            title: 'Alpha',
            initRoadmap: true,
            workspaceRoot: ws,
        });
        expect(nextFreePlanId(plansDir, 'task')).toBe('01-task');
    });

    it('renders the real workspace .agents/plans/ folders cleanly through buildMonitorTabsPayload (read-only)', () => {
        const wsRoot = path.resolve(__dirname, '..');
        const realPlansDir = path.join(wsRoot, '.agents', 'plans');
        if (!fs.existsSync(realPlansDir)) { return; }

        clearPlanOrchestratorCache();
        const realSnap = scanRoadmapPlans(wsRoot);
        expect(realSnap.exists).toBe(true);

        // Unmasked full document tabs render
        const unmasked = buildMonitorTabsPayload({
            currentUsage: null,
            allTrajectories: [],
            allTrajectoryUsages: [],
            modelConfigs: [],
            privacyMasked: false,
            roadmapPlans: realSnap,
            planGuideDismissed: true,
        });
        expect(unmasked.sessions).toContain('id="plans-orchestrator-section"');
        if (realSnap.plans.length > 0) {
            expect(unmasked.sessions).toContain('data-plans-group="active"');
            expect(unmasked.sessions).toContain('Roadmap .md');
            expect(unmasked.sessions).toContain('Execution Log');
            for (const p of realSnap.plans) {
                expect(unmasked.sessions).toContain(p.id);
            }
        } else {
            expect(unmasked.sessions).toContain('data-plans-empty="true"');
            expect(unmasked.sessions).toContain('data-plans-dir-exists="true"');
            expect(unmasked.sessions).toContain('.agents/plans/ Exists');
        }

        // Default IDE/App local mode (account PII masked, displayPolicy='local') must keep plan actions interactive
        const localDisplay = buildDisplayMetadata(
            { scope: { host: 'ide', windowId: 'test-local-win', explicitPrivacy: false }, secret: Buffer.alloc(32, 1) },
            { trajectories: [], fallbacks: [], active: [], settled: [] },
        );
        const localDefault = buildMonitorTabsPayload(withDisplayMetadata({
            currentUsage: null,
            allTrajectories: [],
            allTrajectoryUsages: [],
            modelConfigs: [],
            privacyMasked: true,
            roadmapPlans: realSnap,
            planGuideDismissed: true,
        }, localDisplay));
        expect(localDefault.sessions).toContain('data-privacy-masked="false"');
        if (realSnap.plans.length > 0) {
            expect(localDefault.sessions).toContain(realSnap.plans[0].id);
            expect(localDefault.sessions).not.toContain('data-action="buildPlanHandoff" data-plan-id="' + realSnap.plans[0].id + '" data-plan-mode="implement" disabled');
        }

        // Strict Privacy Shield render must still show groups/counts without leaking absolute workspace path or plan ids
        const strictDisplay = buildDisplayMetadata(
            { scope: { host: 'ide', windowId: 'test-strict-win', explicitPrivacy: true }, secret: Buffer.alloc(32, 2) },
            { trajectories: [], fallbacks: [], active: [], settled: [] },
        );
        const masked = buildMonitorTabsPayload(withDisplayMetadata({
            currentUsage: null,
            allTrajectories: [],
            allTrajectoryUsages: [],
            modelConfigs: [],
            privacyMasked: true,
            roadmapPlans: redactRoadmapPlansForPrivacy(realSnap),
            planGuideDismissed: true,
        }, strictDisplay));
        expect(masked.sessions).toContain('data-privacy-masked="true"');
        expect(masked.sessions).toContain(realSnap.plans.length > 0 ? 'data-plans-group="active"' : 'data-plans-empty="true"');
        expect(masked.sessions).not.toContain(wsRoot);
    });

    it('auto-moves leftover todo handoff files to done when scanning a plan manually marked done and includes move step in review prompt', () => {
        const ws = makeTmpDir();
        const plansDir = resolvePlansDir(ws);
        const created = createPlanScaffold(plansDir, { id: '2026-12-21-10-00-auto-done-move', title: 'Auto move done tasks' });
        expect(created.ok).toBe(true);

        const initialSnap = scanRoadmapPlans(ws);
        const plan = initialSnap.plans[0];
        const reviewPrompt = buildPlanHandoffPrompt(plan, 'review', { overrideProvider: 'antigravity' });
        expect(reviewPrompt.prompt).toContain(`.agents/plans/${plan.id}/done/`);

        const todoDir = path.join(plansDir, plan.id, 'todo');
        fs.mkdirSync(todoDir, { recursive: true });
        const todoFile = path.join(todoDir, '01-implement-antigravity.md');
        fs.writeFileSync(todoFile, [
            '---',
            'id: 01-implement-antigravity',
            `plan_id: ${plan.id}`,
            'mode: implement',
            'target_provider: antigravity',
            'status: open',
            '---',
            '# Handoff',
        ].join('\n'), 'utf8');

        // Simulate reviewer agent directly editing plan.md frontmatter to status: done without moving todo files
        const rawPlan = fs.readFileSync(created.planPath, 'utf8');
        fs.writeFileSync(created.planPath, rawPlan.replace(/status:\s*todo/, 'status: done'), 'utf8');

        clearPlanOrchestratorCache();
        const afterSnap = scanRoadmapPlans(ws);
        const donePlan = afterSnap.plans[0];
        expect(donePlan.status).toBe('done');
        expect(donePlan.handoffs).toHaveLength(1);
        expect(donePlan.handoffs![0].bucket).toBe('done');
        expect(fs.existsSync(todoFile)).toBe(false);
        const movedFile = path.join(plansDir, plan.id, 'done', '01-implement-antigravity.md');
        expect(fs.existsSync(movedFile)).toBe(true);
        expect(fs.readFileSync(movedFile, 'utf8')).toContain('status: done');
    });

    it('renders Run/Stop dispatch actions, clickable CLI setup chips, and live run status banner', () => {
        const ws = makeTmpDir();
        const plansDir = resolvePlansDir(ws);
        createPlanScaffold(plansDir, { id: '2026-12-21-12-30-run-ui', title: 'Run UI test' });
        const snap = scanRoadmapPlans(ws);
        const plan = snap.plans[0];

        const runningHtml = buildPlansOrchestratorSection({
            roadmapPlans: snap,
            cliStatuses: [
                { provider: 'claude-code', available: false, resolvedPath: null, version: null, source: 'missing', extensionDetected: true },
                { provider: 'codex', available: true, resolvedPath: 'codex.exe', version: '0.173.0', source: 'extension', extensionDetected: true, authReady: true },
            ],
            planRunStates: {
                [plan.id]: {
                    planId: plan.id,
                    phase: 'running',
                    provider: 'codex',
                    mode: 'implement',
                    round: 0,
                    maxRounds: 3,
                    worktreeBranch: null,
                    startedAtMs: 1000,
                    finishedAtMs: null,
                    lastMessage: 'Editing src/foo.ts',
                    sessionId: 'codex:t1',
                },
            },
            sessionKeyByRawId: { 'codex:t1': 's:0123456789abcdef01234567' },
        });
        expect(runningHtml).toContain('data-action="cancelPlanCliRun"');
        expect(runningHtml).toContain('data-action="openCliSetupGuide"');
        expect(runningHtml).toContain('Plugin Only — Setup');
        expect(runningHtml).toContain('Editing src/foo.ts');
        expect(runningHtml).toContain('data-sx-open="s:0123456789abcdef01234567"');

        const idleHtml = buildPlansOrchestratorSection({
            roadmapPlans: snap,
            cliStatuses: [
                { provider: 'antigravity', available: false, resolvedPath: null, version: null, source: 'missing' },
            ],
        });
        expect(idleHtml).toContain('data-action="runPlanCli"');
        expect(idleHtml).toContain('(Setup)');
    });
});
