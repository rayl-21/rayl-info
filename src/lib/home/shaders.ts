// Stages: 0 name, 1 starfield, 2 globe, 3 galaxy, 4 small name over the footer.
export const particleVertex = /* glsl */ `
attribute vec3 aText; attribute vec3 aStar; attribute vec3 aGlobe; attribute vec3 aGalaxy;
attribute float aRand; attribute float aTone; attribute float aLand;
uniform float uTime, uMorph, uRot, uSpin, uPR, uSize, uMouseStrength;
uniform float uTextScale, uTextY, uFooterY, uObj, uTilt;
uniform vec3 uMouse, uGlobeOff, uGalaxyOff;
varying float vTone; varying float vAlpha;

vec3 rotY(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(p.x*c+p.z*s, p.y, -p.x*s+p.z*c); }
vec3 rotX(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(p.x, p.y*c-p.z*s, p.y*s+p.z*c); }

vec3 stage(float i){
  if (i < .5) return aText * vec3(uTextScale, uTextScale, 1.) + vec3(0., uTextY, 0.);
  if (i < 1.5) return aStar;
  if (i < 2.5) return rotX(rotY(aGlobe, uRot), uTilt) * uObj + uGlobeOff;
  if (i < 3.5) return rotX(rotY(aGalaxy, uSpin), .62) * uObj + uGalaxyOff;
  return aText * vec3(uTextScale * .42, uTextScale * .42, 1.) + vec3(0., uFooterY, -1.);
}
// Each formation's look: x lifts the tone, y scales alpha, z scales point size.
vec3 look(float i){
  if (i < .5) return vec3(.5, 1.15, 1.);
  if (i < 1.5) return vec3(0., 1.4, 1.);
  if (i < 2.5) {
    // Lit from the upper left; the far side stays in shadow.
    vec3 g = rotX(rotY(aGlobe, uRot), uTilt);
    float light = clamp(dot(normalize(g), normalize(vec3(-.55, .5, .67))), 0., 1.);
    float face = smoothstep(-.6, .5, g.z / 2.5);
    // North America is drawn in brighter dots, so the lanes run over land and the ocean recedes.
    return vec3(.05 + .2 * light + .4 * aLand, mix(.4, 1., light) * mix(.35, 1., face) * mix(.3, 1.4, aLand), mix(.7, .9, aLand));
  }
  if (i < 3.5) {
    // Brightest on the inner turn; the outer arms thin out to a fine haze.
    float r = length(aGalaxy.xz);
    float outer = smoothstep(2.4, 5.2, r);
    return vec3(.7 * (1. - smoothstep(.2, 3., r)), mix(1., .2, outer), mix(1., .6, outer));
  }
  // The footer name keeps half its points at a finer size, so it stays quieter than the hero.
  return vec3(.3, step(.3, fract(aRand * 7.31)), .42);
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
  vec2 ndc = gl_Position.xy / gl_Position.w;
  // The starfield steps back behind the thesis copy on the left and under the nav.
  float behindText = mix(.06, 1., smoothstep(0., .6, ndc.x)) * mix(0., 1., smoothstep(.9, .74, ndc.y));
  // Visible stars gather in one loose diagonal sweep across the right of the frame.
  behindText *= mix(.3, 1., 1. - smoothstep(.0, .5, abs(ndc.y - (ndc.x * 1.3 - .55))));
  // Only three in ten particles stay lit as stars, so the field reads as a sky and not as dust.
  float starKeep = step(.7, aRand);
  float grain = fract(aRand * 97.13);

  vec3 L = mix(look(i0), look(i1), f);
  float shade = clamp(aTone + L.x, 0., 1.);
  float nearCopy = mix(1., mix(.5, 1., behindText), starW);
  gl_PointSize = uSize * (.55 + grain * .45) * uPR / -mv.z * (.6 + shade * .8) * (1. + step(.99, aTone) * .3) * L.z * nearCopy;
  vTone = shade;
  vAlpha = (.35 + aRand * .5) * L.y * (.6 + shade * .45) * mix(1., behindText * starKeep, starW) * (1. + burst * .4) + force * .2;
}`;

export const particleFragment = /* glsl */ `
uniform vec3 uLow, uMid, uHigh;
varying float vTone; varying float vAlpha;
void main(){
  float a = smoothstep(.5, .32, length(gl_PointCoord - .5));
  vec3 c = vTone < .5 ? mix(uLow, uMid, vTone * 2.) : mix(uMid, uHigh, vTone * 2. - 1.);
  gl_FragColor = vec4(c, a * min(vAlpha, 1.));
}`;
