import { useEffect, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import * as THREE from 'three';

function paving() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#928775';
  ctx.fillRect(0, 0, 512, 256);
  const stone = ['#b9ad98', '#bdb19b', '#b6aa96', '#bfb39f'];
  for (let row = 0; row < 2; row++) {
    for (let col = -1; col < 2; col++) {
      ctx.fillStyle = stone[row * 2 + (col + 2) % 2];
      ctx.fillRect(col * 256 + row * 128 + 1, row * 128 + 1, 254, 126);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(30, 30);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function PalaceCourt() {
  const [main, side] = useLoader(THREE.TextureLoader, ['/stages/palace/main.png', '/stages/palace/side.png']);
  main.colorSpace = side.colorSpace = THREE.SRGBColorSpace;
  const stone = useMemo(paving, []);
  useEffect(() => () => stone.dispose(), [stone]);
  function facade(texture: THREE.Texture, x: number, z: number, width: number) {
    const image = texture.image as HTMLImageElement;
    const height = width * image.height / image.width;
    return <mesh position={[x, height/2, z]}>
      <planeGeometry args={[width, height]}/>
      <meshBasicMaterial map={texture} alphaTest={0.45} toneMapped={false}/>
    </mesh>;
  }
  return <group>
    <mesh rotation={[-Math.PI/2,0,0]} position={[-10,0,2]} receiveShadow>
      <planeGeometry args={[180,90]}/><meshStandardMaterial map={stone} roughness={1}/>
    </mesh>
    <mesh position={[0,1.3,-39]}><boxGeometry args={[180,2.6,0.5]}/><meshStandardMaterial color="#a97c68"/></mesh>
    <mesh position={[0,2.65,-39]}><boxGeometry args={[180,.18,.8]}/><meshStandardMaterial color="#585551"/></mesh>
    {facade(side,-36,-29,27)}
    {facade(side,36,-29,27)}
    {facade(main,0,-25,29)}
    {[-49,-42.5,-36,-29.5,-23,-16.5].map(x =>
      <group key={x} position={[x,0,6.5]}>
        <mesh position={[0,3.25,0]} castShadow><cylinderGeometry args={[.23,.27,6.5,20]}/><meshStandardMaterial color="#884933"/></mesh>
        <mesh position={[0,.13,0]}><cylinderGeometry args={[.38,.44,.26,16]}/><meshStandardMaterial color="#958773"/></mesh>
      </group>)}
    <mesh position={[-32.75,6.3,6.5]}><boxGeometry args={[33.4,.48,.64]}/><meshStandardMaterial color="#694637"/></mesh>
    <mesh position={[-32.75,6.6,7.8]}><boxGeometry args={[33.4,.22,3.5]}/><meshStandardMaterial color="#4b4039"/></mesh>
  </group>;
}
