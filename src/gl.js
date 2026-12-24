import { sky } from './astro.js';

const BG_V = `#version 300 es
in vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }`;
const BG_F = `#version 300 es
precision highp float; out vec4 o;
uniform vec3 F,R,U; uniform vec4 cam; uniform float H; uniform vec3 top,low,glow,sun,ground; uniform float dark; uniform mat3 Mi; uniform sampler2D mw; uniform float hasMw;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  vec2 px=vec2(gl_FragCoord.x,H-gl_FragCoord.y);
  vec2 q=vec2(px.x-cam.x,cam.y-px.y)/cam.z; float k=4./(4.+dot(q,q));
  vec3 v=F*(2.*k-1.)+R*q.x*k+U*q.y*k;
  float alt=asin(clamp(v.z,-1.,1.));
  float hz=alt*cam.z/k; // distance to the horizon in pixels
  vec3 c=mix(low,top,1.-pow(1.-clamp(v.z*1.12,0.,1.),2.6));
  float near=max(0.,dot(normalize(vec3(v.xy,0.)),normalize(vec3(sun.xy,1e-4))));
  c=mix(c,glow,pow(near,2.)*exp(-max(alt,0.)*4.2)*.85);
  if(hasMw>0.&&dark>0.){
    vec3 e=Mi*v; float u=.5-atan(e.y,e.x)/6.2831853; float w=.5-asin(clamp(e.z,-1.,1.))/3.14159265;
    float m=textureLod(mw,vec2(u,w),0.).r; m=max(0.,m-.15);
    c+=vec3(.80,.86,.74)*pow(m,1.4)*.74*dark*smoothstep(0.,.5,v.z);
  }
  c+=(hash(px)-.5)/160.;
  o=vec4(mix(ground,c,clamp(hz+.5,0.,1.)),1.);
}`;
// Every star is a capsule between where it was and where it is, so movement draws true trails.
const ST_V = `#version 300 es
precision highp float;
in vec2 q; in vec3 v; in float mag; in vec3 rgb; in float seed;
uniform mat3 M0,M1; uniform vec3 F,R,U; uniform vec4 cam; uniform vec2 S; uniform float unit,fade,time,twinkle,trail;
out vec2 l; out vec4 c; flat out float len; flat out float r;
vec3 lift(vec3 a){ float h=degrees(asin(clamp(a.z,-1.,1.))); if(h<-1.) return a; h+=1.02/tan(radians(h+10.3/(h+5.11)))/60.; h=radians(h); return vec3(normalize(a.xy+1e-9)*cos(h),sin(h)); }
vec2 pr(vec3 a){ float d=dot(a,F); float k=2./(1.+max(d,-.9))*cam.z; return vec2(cam.x+k*dot(a,R),cam.y-k*dot(a,U)); }
void main(){
  vec3 a=lift(M0*v),b=lift(M1*v); vec2 A=pr(a),B=pr(b);
  r=2.35*pow(10.,-.108*mag)*unit; float al=clamp(1.22-.145*mag,.2,1.);
  float lo=min(a.z,b.z);
  if(lo<.002||min(dot(a,F),dot(b,F))<-.6){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float air=1./(max(b.z,0.)+.12);
  al*=mix(.45,1.,smoothstep(0.,.22,b.z));
  al*=1.-twinkle*min(.55,.045*air)*(.5+.5*sin(time*(3.+seed*5.)+seed*61.));
  vec2 D=B-A; len=length(D); vec2 t=len>.01?D/len:vec2(1.,0.); vec2 n=vec2(-t.y,t.x);
  float g=mag<1.6&&trail<.5?r*4.2:r+1.5; l=trail>.5?vec2(q.x>0.?len:0.,q.y*g):vec2(q.x>0.?len+g:-g,q.y*g);
  vec2 P=A+t*l.x+n*l.y; gl_Position=vec4(P.x/S.x*2.-1.,1.-P.y/S.y*2.,0.,1.);
  float lift1=trail>.5?1./(1.+len/(r*16.)):1.;
  c=vec4(rgb,al*fade*lift1);
}`;
const ST_F = `#version 300 es
precision highp float; in vec2 l; in vec4 c; flat in float len; flat in float r; out vec4 o;
void main(){ float d=length(vec2(l.x-clamp(l.x,0.,len),l.y)); float a=clamp(r-d+.5,0.,1.); a=max(a,.16*exp(-d*d/(r*r*3.2))*step(1.9,r)); o=vec4(c.rgb,1.)*a*c.a; }`;
const LN_V = `#version 300 es
precision highp float; in vec2 q; in vec3 a0; in vec3 b0; uniform mat3 M1; uniform vec3 F,R,U; uniform vec4 cam; uniform vec2 S; uniform float w; out float d; out float z;
vec3 lift(vec3 a){ float h=degrees(asin(clamp(a.z,-1.,1.))); if(h<-1.) return a; h+=1.02/tan(radians(h+10.3/(h+5.11)))/60.; h=radians(h); return vec3(normalize(a.xy+1e-9)*cos(h),sin(h)); }
vec2 pr(vec3 a){ float k=2./(1.+max(dot(a,F),-.9))*cam.z; return vec2(cam.x+k*dot(a,R),cam.y-k*dot(a,U)); }
void main(){ vec3 a=lift(M1*a0),b=lift(M1*b0); if(min(dot(a,F),dot(b,F))<-.6){gl_Position=vec4(2.);return;}
 vec2 A=pr(a),B=pr(b); vec2 t=normalize(B-A+1e-5); vec2 n=vec2(-t.y,t.x); d=q.y*(w*.5+1.); vec2 P=mix(A,B,step(0.,q.x))+n*d; z=mix(a.z,b.z,step(0.,q.x)); gl_Position=vec4(P.x/S.x*2.-1.,1.-P.y/S.y*2.,0.,1.); }`;
const LN_F = `#version 300 es
precision highp float; in float d; in float z; uniform float w; uniform vec4 col; out vec4 o; void main(){ float a=clamp(w*.5-abs(d)+.5,0.,1.)*step(0.,z)*col.a; o=vec4(col.rgb*a,a); }`;

export function createGL(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const prog = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
      const sh = gl.createShader(t);
      gl.shaderSource(sh, s); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u, at: (n) => gl.getAttribLocation(p, n) };
  };
  const [bg, st, ln] = [prog(BG_V, BG_F), prog(ST_V, ST_F), prog(LN_V, LN_F)];
  const buf = (data) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
  const attr = (pr, name, b, size, stride, off, div) => {
    const i = pr.at(name); if (i < 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, off); gl.vertexAttribDivisor(i, div);
  };
  const quad = buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
  const vaoB = gl.createVertexArray(); gl.bindVertexArray(vaoB); attr(bg, 'p', quad, 2, 0, 0, 0);
  let vaoS, vaoL, nL = 0, vecBuf, tex = null;

  return {
    gl,
    upload() {
      vaoS = gl.createVertexArray(); gl.bindVertexArray(vaoS);
      attr(st, 'q', quad, 2, 0, 0, 0);
      vecBuf = buf(sky.vec); attr(st, 'v', vecBuf, 3, 0, 0, 1);
      attr(st, 'mag', buf(sky.mag), 1, 0, 0, 1);
      attr(st, 'rgb', buf(sky.rgb), 3, 0, 0, 1);
      const seed = new Float32Array(sky.n); for (let i = 0; i < sky.n; i++) seed[i] = (i * 0.618034) % 1;
      attr(st, 'seed', buf(seed), 1, 0, 0, 1);
      const flat = new Float32Array(sky.cons.flatMap((c) => c.segs.flatMap(([a, b]) => [...a, ...b])));
      nL = flat.length / 6; const b = buf(flat);
      vaoL = gl.createVertexArray(); gl.bindVertexArray(vaoL);
      attr(ln, 'q', quad, 2, 0, 0, 0); attr(ln, 'a0', b, 3, 24, 0, 1); attr(ln, 'b0', b, 3, 24, 12, 1);
    },
    moved() { gl.bindBuffer(gl.ARRAY_BUFFER, vecBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, sky.vec); },
    milkyWay(img) {
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    },
    /** trail: list of matrices, oldest first, when the sky is wheeling; otherwise null */
    draw({ cam, M, tone, sun, ground, unit, time, twinkle, lines, fade, trail }) {
      const [W, H] = [canvas.width, canvas.height];
      gl.viewport(0, 0, W, H);
      const common = (p) => { gl.useProgram(p.p); gl.uniform3fv(p.u.F, cam.f); gl.uniform3fv(p.u.R, cam.r); gl.uniform3fv(p.u.U, cam.u); gl.uniform4f(p.u.cam, cam.cx, cam.cy, cam.s, 0); };
      common(bg); gl.disable(gl.BLEND);
      gl.uniform1f(bg.u.H, H); gl.uniform3fv(bg.u.top, tone.top); gl.uniform3fv(bg.u.low, tone.low); gl.uniform3fv(bg.u.glow, tone.glow); gl.uniform3fv(bg.u.sun, sun); gl.uniform3fv(bg.u.ground, ground); gl.uniform1f(bg.u.dark, tone.dark);
      gl.uniformMatrix3fv(bg.u.Mi, false, M); // row-major M read as columns is its inverse
      gl.uniform1f(bg.u.hasMw, tex ? 1 : 0); if (tex) gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.bindVertexArray(vaoB); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!vaoS) return;
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (lines > 0.01) {
        common(ln); gl.uniform2f(ln.u.S, W, H); gl.uniform1f(ln.u.w, Math.max(1, unit * 0.9)); gl.uniform4f(ln.u.col, 0.95, 0.77, 0.76, 0.5 * lines); gl.uniformMatrix3fv(ln.u.M1, true, M);
        gl.bindVertexArray(vaoL); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nL);
      }
      gl.blendFunc(gl.ONE, gl.ONE);
      common(st); gl.uniform2f(st.u.S, W, H); gl.uniform1f(st.u.unit, unit); gl.uniform1f(st.u.time, time); gl.uniform1f(st.u.twinkle, twinkle);
      gl.bindVertexArray(vaoS);
      if (trail) {
        gl.uniform1f(st.u.trail, 1);
        for (let i = 1; i < trail.length; i++) {
          gl.uniformMatrix3fv(st.u.M0, true, trail[i - 1]); gl.uniformMatrix3fv(st.u.M1, true, trail[i]);
          gl.uniform1f(st.u.fade, fade * (0.15 + 0.85 * (i / (trail.length - 1)) ** 2));
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.min(sky.n, 3200));
        }
      } else {
        gl.uniform1f(st.u.trail, 0); gl.uniform1f(st.u.fade, fade);
        gl.uniformMatrix3fv(st.u.M0, true, M); gl.uniformMatrix3fv(st.u.M1, true, M);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sky.n);
      }
    },
  };
}
