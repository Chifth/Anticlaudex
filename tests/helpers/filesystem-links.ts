import { linkSync, symlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

// Keep exercising real filesystem resolution on Windows without Developer Mode.
// Only fall back when creating the symlink itself requires an unavailable privilege.
export function fixtureLink(target: string, link: string, kind: 'directory' | 'escape' | 'leaf' | 'identity'): string {
    try {
        symlinkSync(target, link, kind === 'directory' ? 'dir' : 'file');
    } catch (error) {
        if (process.platform !== 'win32' || (error as NodeJS.ErrnoException).code !== 'EPERM') { throw error; }
        if (kind === 'identity') {
            linkSync(target, link);
        } else if (kind === 'escape') {
            symlinkSync(dirname(target), link, 'junction');
            return join(link, basename(target));
        } else {
            // A leaf junction is itself a reparse point at the exact manifest path.
            symlinkSync(kind === 'directory' ? target : dirname(target), link, 'junction');
        }
    }
    return link;
}
