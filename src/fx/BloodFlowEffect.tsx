'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { Card } from '../core/schema';
import {
  getCardCanvas, loadPortrait, loadStyle, loadDeckStyles,
  resolveCardArt, resolveStyleId, subscribePortraits, subscribeStyles, subscribeDeckStyles,
} from '../three/cardTexture';

const bloodVertex = `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
const bloodFragment = `
precision highp float;
uniform sampler2D uCard; uniform float uCoverage; uniform float uTime; varying vec2 vUv;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
float stream(vec2 uv,float x,float sway,float length,float width){float path=x+sway*(uv.y-.12)+sin(uv.y*9.+uTime*.5+x*13.)*.025;float band=1.-smoothstep(width*.35,width,abs(uv.x-path));float reach=smoothstep(.035,length,uv.y);float breaks=smoothstep(.32,.72,noise(vec2(path*23.,uv.y*17.+uTime*.12)));return band*reach*(.58+breaks*.42);}
void main(){vec4 card=texture2D(uCard,vUv);vec2 uv=vUv;float n=noise(uv*15.+uTime*.06)*.5+noise(uv*38.)*.3+noise(uv*76.)*.2;float stain=0.;stain+=stream(uv,.08,.04,.78,.055);stain+=stream(uv,.26,-.07,.62,.032);stain+=stream(uv,.46,.1,.82,.073);stain+=stream(uv,.68,-.06,.55,.04);stain+=stream(uv,.85,.08,.72,.05);stain*=smoothstep(.08,.82,uCoverage);float edge=stain*(.3+.45*n);vec3 blood=mix(vec3(.36,.004,.01),vec3(.13,.001,.004),n);float gloss=pow(max(0.,1.-abs(uv.x-.31-.16*sin(uv.y*8.))),18.)*stain*.28;vec3 color=mix(card.rgb,blood,clamp(edge*.48,0.,.56))+gloss*vec3(1.,.34,.28);gl_FragColor=vec4(color,card.a);}`;

interface DropBody { body: RAPIER.RigidBody; mesh: THREE.Mesh; trail: THREE.Line; seed: number }

export interface BloodFlowEffectProps { card: Card; duration?: number; paused?: boolean; className?: string }

/** WebGL 液体遮罩配合 Rapier 重力滴落，血迹只浸染大部分牌面并保留卡面。 */
export function BloodFlowEffect({ card, duration = 5, paused = false, className = '' }: BloodFlowEffectProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(paused);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  const cycle = Number.isFinite(duration) ? Math.max(2, duration) : 5;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    void (async () => {
      await RAPIER.init();
      if (disposed) return;
      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); renderer.setClearColor(0, 0);
      renderer.domElement.setAttribute('role', 'img'); renderer.domElement.setAttribute('aria-label', `${card.name} 流血特效`); host.appendChild(renderer.domElement);
      const scene = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(34, 16 / 9, .1, 30); camera.position.z = 6.3;
      const world = new RAPIER.World({ x: 0, y: -2.4, z: 0 });
      const texture = new THREE.CanvasTexture(getCardCanvas(resolveCardArt(card), { width: 640 })); texture.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.ShaderMaterial({ vertexShader: bloodVertex, fragmentShader: bloodFragment, uniforms: { uCard: { value: texture }, uCoverage: { value: 0 }, uTime: { value: 0 } } });
      const cardMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 3), material); scene.add(cardMesh);
      const light = new THREE.DirectionalLight(0xffa1a0, 1.7); light.position.set(-2, 4, 5); scene.add(new THREE.AmbientLight(0x6b0b16, .32), light);
      const streamXs = [-.82, -.47, -.08, .35, .78]; const drops: DropBody[] = []; const dropMaterial = new THREE.MeshPhysicalMaterial({ color: 0x770714, roughness: .16, metalness: .02, clearcoat: 1, clearcoatRoughness: .08 });
      for (let i = 0; i < streamXs.length; i++) {
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(streamXs[i], 1.52, .16).setLinvel((i - 2) * .09, -.8 - i * .07, 0));
        world.createCollider(RAPIER.ColliderDesc.ball(.055 + (i % 2) * .025).setRestitution(.03).setFriction(.8), body);
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(.055 + (i % 2) * .025, 10, 7), dropMaterial);
        const trail = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x7d0712, transparent: true, opacity: 0 }));
        scene.add(mesh, trail); drops.push({ body, mesh, trail, seed: i * 1.87 });
      }
      const resize = () => { const width = Math.max(1, host.clientWidth); const height = Math.max(1, host.clientHeight); renderer.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix(); };
      const observer = new ResizeObserver(resize); observer.observe(host); resize(); let elapsed = 0; let last = performance.now(); let raf = 0;
      const tick = (now: number) => {
        if (!pausedRef.current) elapsed += Math.min(.04, (now - last) / 1000); last = now; const p = (elapsed % cycle) / cycle;
        material.uniforms.uCoverage.value = Math.min(1, Math.max(0, (p - .06) / .78)); material.uniforms.uTime.value = elapsed;
        if (p < .06) drops.forEach((drop, i) => drop.body.setTranslation({ x: streamXs[i], y: 1.52, z: .16 }, true));
        world.step();
        drops.forEach((drop, i) => { const pos = drop.body.translation(); drop.mesh.position.set(pos.x, Math.max(-1.38, Math.min(1.4, pos.y)), .18); if (pos.y < -1.48 || (p > .82 && i % 2 === 0)) drop.body.setTranslation({ x: streamXs[i], y: 1.52, z: .16 }, true); });
        renderer.render(scene, camera); raf = requestAnimationFrame(tick);
      };
      tick(last);
      cleanup = () => { cancelAnimationFrame(raf); observer.disconnect(); texture.dispose(); cardMesh.geometry.dispose(); material.dispose(); dropMaterial.dispose(); drops.forEach((drop) => { drop.mesh.geometry.dispose(); drop.trail.geometry.dispose(); const trailMaterial = Array.isArray(drop.trail.material) ? drop.trail.material[0] : drop.trail.material; trailMaterial.dispose(); }); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); };
    })();
    return () => { disposed = true; cleanup?.(); };
  }, [card, cycle]);

  useEffect(() => { const rebuild = () => { const art = resolveCardArt(card); if (art.portrait) loadPortrait(art.portrait); const styleId = resolveStyleId(art); if (styleId) void loadStyle(styleId); void loadDeckStyles(); }; rebuild(); const offs = [subscribePortraits(rebuild), subscribeStyles(rebuild), subscribeDeckStyles(rebuild)]; return () => offs.forEach((off) => off()); }, [card]);
  return <div ref={hostRef} className={`fx-blood ${className}`.trim()} />;
}
