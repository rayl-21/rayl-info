// Stages: 0 name, 1 starfield, 2 globe, 3 galaxy, 4 small name over the footer.
export const particleVertex = /* glsl */ `
attribute vec3 aText; attribute vec3 aStar; attribute vec3 aGlobe; attribute vec3 aGalaxy;
attribute float aRand; attribute float aCyan;
uniform float uTime, uMorph, uRot, uSpin, uPR, uSize, uMouseStrength;
uniform float uTextScale, uTextY, uFooterY, uObj;
uniform vec3 uMouse, uGlobeOff, uGalaxyOff;
varying float vCyan; varying float vAlpha;

vec3 rotY(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(p.x*c+p.z*s, p.y, -p.x*s+p.z*c); }
vec3 rotX(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(p.x, p.y*c-p.z*s, p.y*s+p.z*c); }

vec3 stage(float i){
  if (i < .5) return aText * vec3(uTextScale, uTextScale, 1.) + vec3(0., uTextY, 0.);
  if (i < 1.5) return aStar;
  if (i < 2.5) return rotX(rotY(aGlobe, uRot), .32) * uObj + uGlobeOff;
  if (i < 3.5) return rotX(rotY(aGalaxy, uSpin), .62) * uObj + uGalaxyOff;
  return aText * vec3(uTextScale * .55, uTextScale * .55, 1.) + vec3(0., uFooterY, -1.);
}
float density(float i){
  if (i < .5) return .62;
  if (i < 1.5) return 1.25;
  if (i < 2.5) return .6;
  if (i < 3.5) return 1.;
  return .62;
}

void main(){
  float m = clamp(uMorph, 0., 4.);
  float i0 = floor(m), i1 = min(i0 + 1., 4.);
  float f = clamp(fract(m) * 1.7 - aRand * .7, 0., 1.);
  f = f * f * (3. - 2. * f);
  vec3 p = mix(stage(i0), stage(i1), f);
  float burst = sin(f * 3.14159);
  p += normalize(p + vec3(.001)) * burst * (1.2 + aRand * 2.2);
  p.y += burst * sin(aRand * 50. + uTime) * .6;

  float starW = 1. - abs(clamp(m, 0., 2.) - 1.);
  p += vec3(sin(uTime * .35 + aRand * 40.), cos(uTime * .3 + aRand * 31.), sin(uTime * .25 + aRand * 17.)) * (.03 + .22 * starW);

  vec2 d = p.xy - uMouse.xy;
  float force = smoothstep(1., 0., length(d)) * uMouseStrength;
  p.xy += normalize(d + .0001) * force * .75;
  p.z += force * .6;

  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  float dn = mix(density(i0), density(i1), f);
  gl_PointSize = uSize * (.35 + aRand * .9) * uPR / -mv.z * (1. + aCyan * .5) * mix(.75, 1., dn);
  vCyan = aCyan;
  vAlpha = (.25 + aRand * .6) * dn * (1. + aCyan * .6) * (1. + burst * .8) + force * .25;
}`;

export const particleFragment = /* glsl */ `
varying float vCyan; varying float vAlpha;
void main(){
  float a = smoothstep(.5, .05, length(gl_PointCoord - .5));
  gl_FragColor = vec4(mix(vec3(.66, .64, .62), vec3(.13, .83, .93), vCyan), a * vAlpha);
}`;
