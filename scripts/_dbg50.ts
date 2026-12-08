import * as THREE from 'three';
import { compileTimeline } from '../src/core/timeline';
import { parseProject } from '../src/core/validate';
const fixture = await import('../tests/fixture.mjs').catch(() => null);
console.log('fixture module?', Boolean(fixture));
