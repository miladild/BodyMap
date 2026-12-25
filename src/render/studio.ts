import * as THREE from 'three';

// The room that the wet surfaces mirror: a dark photo studio with large soft lamps, built from plain planes. One lamp overhead, a wide one at the
// left front, a tall narrow one at each side behind (they draw the long highlights along the limbs) and a weak warm floor.
export function studio(): THREE.Scene {
  const s = new THREE.Scene(), plane = new THREE.PlaneGeometry(1, 1);
  const lamp = (color: number, power: number, w: number, h: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(x, y, z); m.scale.set(w, h, 1); m.lookAt(0, 0, 0); s.add(m);
  };
  const wall = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide,
    vertexShader: 'varying float vY; void main(){ vY = normalize(position).y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying float vY; void main(){ gl_FragColor = vec4(mix(mix(vec3(0.20,0.15,0.12), vec3(0.13,0.14,0.17), smoothstep(-0.7,0.0,vY)), vec3(0.34,0.37,0.44), smoothstep(0.0,1.0,vY)), 1.0); }' }));
  s.add(wall);
  lamp(0xfff4e6, 9, 7, 5, 0, 10, 2);        // overhead
  lamp(0xffeede, 7, 5, 7, -8, 4, 7);        // main, left front
  lamp(0xdfe9ff, 2.4, 4, 7, 9, 2, 6);       // weak, right front
  lamp(0xe6eeff, 11, 1.6, 9, 9, 2, -5);     // edges
  lamp(0xffe9d6, 8, 1.6, 9, -9, 2, -5);
  return s;
}
export function disposeStudio(s: THREE.Scene) { s.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); }
