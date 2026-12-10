import corridor from '../../public/stages/palace/camera.json';
import { emptyAnimation, FPS, type Track } from './animation';
import { DEFAULT_SIM_STATE, type SimCamera, type SimulatorState } from './types';

export const PALACE_STAGE = 'set:palace-court';
type Pose = Omit<SimCamera, 'orbit'>;
type Shot = { id: string; title: string; seconds: number; poses: { time: number; camera: Pose }[] };

// Studio origin is the card position. The hall stands 25 units behind it.
function pose(time: number, px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov = 44) {
  return { time, camera: { px, py, pz, tx, ty, tz, fov } };
}

export const palaceShots: Shot[] = [
  { id: 'palace-corridor', title: '穿廊见殿', seconds: corridor.duration,
    poses: corridor.keys.map(k => pose(k.time, k.x, corridor.cameraHeight, 15-k.z, k.x, 3.7, -25)) },
  { id: 'palace-approach', title: '中轴推进', seconds: 8,
    poses: [pose(0,0,3,18,0,3,-25), pose(7,0,2.7,6,0,4.4,-25,41), pose(8,0,2.7,6,0,4.4,-25,41)] },
  { id: 'palace-dialogue', title: '殿前对话横移', seconds: 6,
    poses: [pose(0,-2.8,3,10,-1,3,0,38), pose(6,2.8,3,10,1,3,0,38)] },
  { id: 'palace-rise', title: '台阶缓摇至殿顶', seconds: 7,
    poses: [pose(0,0,2,0,0,1.4,-25,36), pose(6,0,2,0,0,8.2,-25,36), pose(7,0,2,0,0,8.2,-25,36)] },
  { id: 'palace-depart', title: '辞朝拉远', seconds: 9,
    poses: [pose(0,0,2.7,7,0,3,0,39), pose(8,0,5,22,0,3,-6,48), pose(9,0,5,22,0,3,-6,48)] },
];

export function palaceSave(shot: Shot, current: SimulatorState = DEFAULT_SIM_STATE): SimulatorState {
  const first = shot.poses[0].camera;
  const tracks: Track[] = [];
  for (const property of Object.keys(first) as (keyof Pose)[]) {
    if (shot.poses.every(p => p.camera[property] === first[property])) continue;
    tracks.push({ target: 'camera', property, keys: shot.poses.map(({time, camera}) =>
      ({ frame: time * FPS, value: camera[property], curve: 'smooth' })) });
  }
  const animation = current.animation ?? emptyAnimation();
  const retained = animation.tracks.filter(t =>
    t.target !== 'camera' && !(t.target === 'env' && t.property === 'stageTexture'));
  const hasContent = current.cards.length || current.texts.length || current.effects.length || retained.length;
  return {
    ...current, camera: { ...first, orbit: false }, env: { ...current.env, stageTexture: PALACE_STAGE },
    animation: { ...animation, tracks: [...retained, ...tracks], excluded: animation.excluded.filter(id => id !== 'env'),
      duration: Math.max(shot.seconds * FPS, hasContent ? animation.duration : 0) },
  };
}
