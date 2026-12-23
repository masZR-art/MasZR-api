/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
// All samples are deterministic. The vertex ID identifies the same particle
// in both shapes, so a pulse can disperse and reassemble the entire surface.
export const vertexSource = `#version 300 es
precision highp float;

uniform float uTime;
uniform float uShape;
uniform float uPulse;
uniform float uScale;
uniform vec2 uPointer;
uniform vec2 uViewport;
uniform int uLayer;
uniform float uSamples;
out vec3 vColor;
out float vSoft;

const float TAU = 6.28318530718;

float random(float seed) {
  float n = fract(seed * 0.1031);
  n *= n + 33.33;
  n *= n + n;
  return fract(n);
}

mat2 rotate(float angle) {
  float c = cos(angle), s = sin(angle);
  return mat2(c,s,-s,c);
}

vec3 spectrum(float f) {
  vec3 cyan = vec3(.14,.84,1.);
  vec3 blue = vec3(.22,.35,1.);
  vec3 violet = vec3(.73,.34,1.);
  return mix(mix(cyan,blue,smoothstep(.02,.58,f)),violet,smoothstep(.45,1.,f));
}

void main() {
  float id = float(gl_VertexID);
  float t = uTime;
  float a = random(id + 1.);
  float b = random(id + 591.32);
  float c = random(id + 763.41);
  float d = random(id + 261.51);
  vec3 p;
  float size;
  vSoft = 0.;
  if (uLayer == 0 || uLayer == 3) {
    // Closed, undulating latitude curves form the outer membrane.
    float u = fract(id / 448.) * TAU;
    float lane = (floor(id / 448.) + .5) * 448. / uSamples;
    float lat = (lane - .5) * 2.86;
    float flow = 2. * u + lat * 3.2 + .67 * t;
    float ripple = sin(flow) + .53*sin(3.*u - lat*4. + .47*t) + .32*sin(5.*u + lat*5. - .64*t);
    float v = lat + .16 * ripple * cos(lat);
    float radius = .91 + .071*ripple + .018*sin(10.*v+3.*u+t) + .024*sin(1.45*t);
    vec3 shell = vec3(cos(v)*cos(u), sin(v), cos(v)*sin(u)) * radius;
    shell.xz = rotate(.77*v + .24*t) * shell.xz;
    shell.yz = rotate(.37*sin(.41*t) + .35) * shell.yz;
    shell.xy = rotate(.51+.21*cos(.55*t)) * shell.xy;

    // Twist a second surface around a torus and curl it into petals.
    float band = lane*TAU + 3.*u + t*.47;
    float tube = .266 + .071*sin(3.*u+t) + .051*sin(4.*band + t);
    float ring = .733 + tube*cos(band) + .075*sin(3.*u + t*.7);
    vec3 petals = vec3(ring*cos(u), ring*sin(u), tube*sin(band)+.26*sin(3.*u-.53*t));
    petals.yz = rotate(.44 + .33*sin(t*.5)) * petals.yz;
    petals.xy = rotate(.28*t) * petals.xy;
    p = mix(shell, petals, uShape);
    p.xz = rotate(uPointer.x*.72) * p.xz;
    p.yz = rotate(-uPointer.y*.72) * p.yz;
    p += vec3(a-.5,b-.5,c-.5) * (.008+.08*pow(d,8.));

    // Lens distortion and local attraction around the pointer.
    vec2 offset = p.xy - uPointer;
    float pull = exp(-6.*dot(offset,offset))*min(1.,length(uPointer)*2.);
    p.xy -= offset * pull * .56;
    p.z += pull*.26;
    float edge = smoothstep(.4,1.,length(p.xy));
    float filament = pow(.5 + .5*sin(44.*lat + 2.*sin(flow) + 1.5*t), 6.);
    float depth = .63 + .37 * smoothstep(-.43,.56,p.z);
    float shine = pow(.5+.5*cos(3.*u+lat*5.+t),8.);
    float hue = clamp(.48 + .43*p.x - .24*p.y + .18*sin(flow),0.,1.);
    vec3 tint = mix(spectrum(hue), vec3(.86,.93,1.), .36*shine + .18*filament);
    vColor = tint * (.10+.54*filament+.39*shine+.28*edge) * depth * (.32+.8*a);
    size = .8 + 1.1*pow(c,3.) + .45*filament;
    if(b > .989) {
      vSoft = 1.;
      size = 5.+d*12.;
      vColor = tint * (.19+shine*.53);
    }
    if (uLayer == 3) {
      // Continuous highlights travel over the underlying particle mesh.
      float strand = floor(id/384.);
      float angle = (floor(mod(id,384.)/2.) + mod(id,2.)) * TAU/192.;
      float phase = strand*.031 + t*.44;
      float group = floor(strand/14.);
      float offset = mod(strand,14.)/14. - .5;
      float fold = 3.*angle + phase + group;
      float curve = .95+.045*sin(fold)+.063*sin(2.*angle-phase)+offset*.13;
      curve -= uShape*(.19+.12*cos(fold));
      p = vec3(curve*cos(angle),curve*sin(angle),.28*sin(fold+offset));
      p.yz = rotate(.27 + group*.66 + .35*sin(phase)) * p.yz;
      p.xz = rotate(group*1.4+uPointer.x*.52) * p.xz;
      p.xy = rotate(.26*t+group+uPointer.y*.39) * p.xy;
      float highlight = pow(.5+.5*cos(3.*angle+phase*5.0+group),6.);
      vColor = spectrum(.45+.48*p.x) * (.037 + .14*highlight) * (1.-smoothstep(0.,.44,uPulse));
      vSoft = 2.;
    }
  } else if (uLayer == 1) {
    // A luminous dust corona with a slowly circulating, sparse outer edge.
    float angle = a*TAU + t*(.04 + .16*c);
    float y = b*2.-1.;
    float r = sqrt(max(0.,1.-y*y));
    p = vec3(r*cos(angle), y, r*sin(angle)) * (.87 + 1.24*pow(c,4.));
    p.xy = rotate(.1*t) * p.xy;
    float twinkle = pow(.5+.5*sin(d*58.+t*2.1),3.);
    vColor = spectrum(.5+.4*p.x) * (.3+twinkle) * (.32+.68*d);
    size = .85 + 1.9*pow(b,4.) + twinkle;
    if (d > .976) {
      vSoft = 1.;
      size = 10.+18.*twinkle;
    }
  } else if (uLayer == 2 || uLayer == 4) {
    // Two streams of optical filaments bend into the core from the edges.
    float side = id < uSamples*.5 ? -1. : 1.;
    bool silk = uLayer == 4;
    float f = silk ? (floor(mod(id,320.)/2.)+mod(id,2.))/160. : (mod(id,320.)+b)/320.;
    float strand = random(floor(id/320.)+2.);
    float lengthX = 1. / uViewport.x;
    float x = mix(.38, lengthX+.4, f);
    float bend = (strand-.5)*1.4;
    float phase = x*1.7 + t*.44 + side*.94;
    float spread = .26 + .17*sin(phase+1.7);
    float y = .25*sin(phase + bend) + .2*cos(.83*x - side*t*.22) + bend*spread;
    if (!silk) y += (a-.5)*(.018+.44*pow(d,5.));
    p = vec3(side*x, y*smoothstep(.3,1.7,x), 0.);
    p.y += uPointer.y * .13 * sin(x);
    float alpha = smoothstep(.48,1.1,x) * (silk ? .067 : .048+.24*pow(c,4.));
    alpha *= .45 + .55*pow(.5+.5*sin(phase*1.9 + bend*4.),2.);
    vColor = spectrum(.51+side*.34+.23*sin(phase+strand)) * alpha;
    size = 1. + .96*b;
    if (silk) vSoft = 2.;
  } else {
    // Concentrated light in the nucleus expands with the impact wave.
    p = vec3(.08*uPointer,0.);
    vColor = vec3(.32,.59,1.)*(.82+.25*sin(t*2.)+uPulse);
    size = 243.+22.*sin(t*2.)+uPulse*115.;
    vSoft = 3.;
  }

  if (uLayer == 0 || uLayer == 1 || uLayer == 3) {
    if (uLayer == 3) {
      p *= 1. + uPulse*.5;
    } else {
      p.xy = rotate(uPulse*(d-.5)*1.7) * p.xy;
      p += (normalize(p)*(.22 + .74*b) + vec3(a,b,c)-.5) * uPulse;
    }
    p.xy += .065*uPointer;
    p.xy *= 1. / (1. - .155*p.z);
    vColor *= 1. + 1.2*uPulse;
  }
  gl_Position = vec4(p.xy * uViewport, 0., 1.);
  gl_PointSize = max(1.,size*uScale);
}`

export const fragmentSource = `#version 300 es
precision highp float;
in vec3 vColor;
in float vSoft;
out vec4 pixel;

void main() {
  if (vSoft == 2.) {
    pixel = vec4(vColor,1.);
    return;
  }
  vec2 uv = gl_PointCoord * 2. - 1.;
  float r2 = dot(uv,uv);
  if (vSoft == 3.) {
    float mist = .13*exp(-r2*4.) + .43*exp(-r2*48.) + 3.*exp(-r2*1140.);
    float ray = .34*exp(-abs(uv.y)*164.-abs(uv.x)*4.);
    pixel = vec4(vColor*(mist+ray),1.);
    return;
  }
  float disc = 1.-smoothstep(.03,1.,r2);
  float glow = exp(-r2*6.)*.22 + exp(-r2*90.);
  pixel = vec4(vColor * mix(disc,glow,vSoft),1.);
}`
