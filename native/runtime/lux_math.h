#pragma once
#include <cmath>
#include <cstring>

struct Vec3f {
    float x = 0, y = 0, z = 0;
    Vec3f() = default;
    Vec3f(float X, float Y, float Z) : x(X), y(Y), z(Z) {}
    Vec3f operator+(const Vec3f& o) const { return {x + o.x, y + o.y, z + o.z}; }
    Vec3f operator-(const Vec3f& o) const { return {x - o.x, y - o.y, z - o.z}; }
    Vec3f operator*(float s) const { return {x * s, y * s, z * s}; }
    Vec3f& operator+=(const Vec3f& o) { x += o.x; y += o.y; z += o.z; return *this; }
};
inline float dot(const Vec3f& a, const Vec3f& b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline Vec3f cross(const Vec3f& a, const Vec3f& b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline float length(const Vec3f& a) { return std::sqrt(dot(a, a)); }
inline Vec3f normalized(const Vec3f& a) { float l = length(a); return l > 1e-12f ? a * (1.0f / l) : Vec3f{0, 0, 0}; }

struct Quatf { float x = 0, y = 0, z = 0, w = 1; };

struct Mat4f {
    float m[16]; // row-major, row r col c = m[r*4+c]
    Mat4f() { std::memset(m, 0, sizeof(m)); m[0] = m[5] = m[10] = m[15] = 1; }
    static Mat4f identity() { return Mat4f(); }
    static Mat4f zero() { Mat4f r; std::memset(r.m, 0, sizeof(r.m)); return r; }
};

inline Mat4f mul(const Mat4f& a, const Mat4f& b) {
    Mat4f r = Mat4f::zero();
    for (int i = 0; i < 4; ++i) for (int j = 0; j < 4; ++j) {
        float s = 0; for (int k = 0; k < 4; ++k) s += a.m[i * 4 + k] * b.m[k * 4 + j];
        r.m[i * 4 + j] = s;
    }
    return r;
}
inline Mat4f transpose4(const Mat4f& a) { Mat4f r; for (int i=0;i<4;i++) for(int j=0;j<4;j++) r.m[i*4+j]=a.m[j*4+i]; return r; }
inline Vec3f transformPoint(const Mat4f& a, const Vec3f& p) {
    float x = a.m[0]*p.x+a.m[1]*p.y+a.m[2]*p.z+a.m[3];
    float y = a.m[4]*p.x+a.m[5]*p.y+a.m[6]*p.z+a.m[7];
    float z = a.m[8]*p.x+a.m[9]*p.y+a.m[10]*p.z+a.m[11];
    float w = a.m[12]*p.x+a.m[13]*p.y+a.m[14]*p.z+a.m[15];
    if (std::fabs(w) > 1e-12f) { x /= w; y /= w; z /= w; }
    return {x, y, z};
}

inline Quatf quatNormalize(Quatf q) {
    float n = std::sqrt(q.x*q.x+q.y*q.y+q.z*q.z+q.w*q.w);
    if (n < 1e-12f) return {0,0,0,1};
    return {q.x/n,q.y/n,q.z/n,q.w/n};
}
inline Quatf quatSlerp(const Quatf& a, Quatf b, float t) {
    if (t <= 0) return quatNormalize(a);
    if (t >= 1) return quatNormalize(b);
    float d = a.x*b.x+a.y*b.y+a.z*b.z+a.w*b.w;
    if (d < 0) { b.x=-b.x;b.y=-b.y;b.z=-b.z;b.w=-b.w; d=-d; }
    Quatf r;
    if (d > 0.9995f) { r = {a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t,a.w+(b.w-a.w)*t}; return quatNormalize(r); }
    float th = std::acos(std::fmin(1.f, d)), s = std::sin(th), wa = std::sin((1-t)*th)/s, wb = std::sin(t*th)/s;
    r = {a.x*wa+b.x*wb,a.y*wa+b.y*wb,a.z*wa+b.z*wb,a.w*wa+b.w*wb};
    return quatNormalize(r);
}
inline Mat4f trsMatrix(const float t[3], const Quatf& q, const float s[3]) {
    Mat4f r = Mat4f::zero();
    float xx=q.x*q.x, yy=q.y*q.y, zz=q.z*q.z, xy=q.x*q.y, xz=q.x*q.z, yz=q.y*q.z, wx=q.w*q.x, wy=q.w*q.y, wz=q.w*q.z;
    r.m[0]=(1-2*(yy+zz))*s[0]; r.m[1]=(2*(xy-wz))*s[1]; r.m[2]=(2*(xz+wy))*s[2]; r.m[3]=t[0];
    r.m[4]=(2*(xy+wz))*s[0]; r.m[5]=(1-2*(xx+zz))*s[1]; r.m[6]=(2*(yz-wx))*s[2]; r.m[7]=t[1];
    r.m[8]=(2*(xz-wy))*s[0]; r.m[9]=(2*(yz+wx))*s[1]; r.m[10]=(1-2*(xx+yy))*s[2]; r.m[11]=t[2];
    r.m[15]=1;
    return r;
}
inline Mat4f rotationEulerDeg(float ax, float ay, float az) {
    // Matches the original compiler's Rx * Ry * Rz convention (row-major here).
    float rx=ax*(3.14159265358979323846f/180.0f), ry=ay*(3.14159265358979323846f/180.0f), rz=az*(3.14159265358979323846f/180.0f);
    float cx=std::cos(rx), sx=std::sin(rx), cy=std::cos(ry), sy=std::sin(ry), cz=std::cos(rz), sz=std::sin(rz);
    Mat4f r = Mat4f::zero();
    r.m[0]=cy*cz; r.m[1]=-cy*sz; r.m[2]=sy; r.m[3]=0;
    r.m[4]=sx*sy*cz+cx*sz; r.m[5]=-sx*sy*sz+cx*cz; r.m[6]=-sx*cy; r.m[7]=0;
    r.m[8]=-cx*sy*cz+sx*sz; r.m[9]=cx*sy*sz+sx*cz; r.m[10]=cx*cy; r.m[11]=0;
    r.m[15]=1;
    return r;
}
inline Mat4f lookAtLh(const Vec3f& eye, const Vec3f& target, const Vec3f& up) {
    Vec3f f = normalized(target - eye), r = normalized(cross(f, up)), u = cross(r, f);
    Mat4f m = Mat4f::identity();
    m.m[0]=r.x; m.m[1]=r.y; m.m[2]=r.z; m.m[3]=-dot(r,eye);
    m.m[4]=u.x; m.m[5]=u.y; m.m[6]=u.z; m.m[7]=-dot(u,eye);
    m.m[8]=f.x; m.m[9]=f.y; m.m[10]=f.z; m.m[11]=-dot(f,eye);
    m.m[12]=0;m.m[13]=0;m.m[14]=0;m.m[15]=1;
    return m;
}
inline Mat4f perspectiveLh(float fovYRadians, float aspect, float zNear, float zFar) {
    float y = 1.0f / std::tan(fovYRadians * 0.5f), x = y / aspect;
    Mat4f m = Mat4f::zero();
    m.m[0]=x; m.m[5]=y; m.m[10]=zFar/(zFar-zNear); m.m[11]=-zNear*zFar/(zFar-zNear); m.m[14]=1; m.m[15]=0;
    return m;
}
inline Mat4f inverse4(const Mat4f& in) {
    const float* a = in.m; float inv[16];
    inv[0]=a[5]*a[10]*a[15]-a[5]*a[11]*a[14]-a[9]*a[6]*a[15]+a[9]*a[7]*a[14]+a[13]*a[6]*a[11]-a[13]*a[7]*a[10];
    inv[4]=-a[4]*a[10]*a[15]+a[4]*a[11]*a[14]+a[8]*a[6]*a[15]-a[8]*a[7]*a[14]-a[12]*a[6]*a[11]+a[12]*a[7]*a[10];
    inv[8]=a[4]*a[9]*a[15]-a[4]*a[11]*a[13]-a[8]*a[5]*a[15]+a[8]*a[7]*a[13]+a[12]*a[5]*a[11]-a[12]*a[7]*a[9];
    inv[12]=-a[4]*a[9]*a[14]+a[4]*a[10]*a[13]+a[8]*a[5]*a[14]-a[8]*a[6]*a[13]-a[12]*a[5]*a[10]+a[12]*a[6]*a[9];
    inv[1]=-a[1]*a[10]*a[15]+a[1]*a[11]*a[14]+a[9]*a[2]*a[15]-a[9]*a[3]*a[14]-a[13]*a[2]*a[11]+a[13]*a[3]*a[10];
    inv[5]=a[0]*a[10]*a[15]-a[0]*a[11]*a[14]-a[8]*a[2]*a[15]+a[8]*a[3]*a[14]+a[12]*a[2]*a[11]-a[12]*a[3]*a[10];
    inv[9]=-a[0]*a[9]*a[15]+a[0]*a[11]*a[13]+a[8]*a[1]*a[15]-a[8]*a[3]*a[13]-a[12]*a[1]*a[11]+a[12]*a[3]*a[9];
    inv[13]=a[0]*a[9]*a[14]-a[0]*a[10]*a[13]-a[8]*a[1]*a[14]+a[8]*a[2]*a[13]+a[12]*a[1]*a[10]-a[12]*a[2]*a[9];
    inv[2]=a[1]*a[6]*a[15]-a[1]*a[7]*a[14]-a[5]*a[2]*a[15]+a[5]*a[3]*a[14]+a[13]*a[2]*a[7]-a[13]*a[3]*a[6];
    inv[6]=-a[0]*a[6]*a[15]+a[0]*a[7]*a[14]+a[4]*a[2]*a[15]-a[4]*a[3]*a[14]-a[12]*a[2]*a[7]+a[12]*a[3]*a[6];
    inv[10]=a[0]*a[5]*a[15]-a[0]*a[7]*a[13]-a[4]*a[1]*a[15]+a[4]*a[3]*a[13]+a[12]*a[1]*a[7]-a[12]*a[3]*a[5];
    inv[14]=-a[0]*a[5]*a[14]+a[0]*a[6]*a[13]+a[4]*a[1]*a[14]-a[4]*a[2]*a[13]-a[12]*a[1]*a[6]+a[12]*a[2]*a[5];
    inv[3]=-a[1]*a[6]*a[11]+a[1]*a[7]*a[10]+a[5]*a[2]*a[11]-a[5]*a[3]*a[10]-a[9]*a[2]*a[7]+a[9]*a[3]*a[6];
    inv[7]=a[0]*a[6]*a[11]-a[0]*a[7]*a[10]-a[4]*a[2]*a[11]+a[4]*a[3]*a[10]+a[8]*a[2]*a[7]-a[8]*a[3]*a[6];
    inv[11]=-a[0]*a[5]*a[11]+a[0]*a[7]*a[9]+a[4]*a[1]*a[11]-a[4]*a[3]*a[9]-a[8]*a[1]*a[7]+a[8]*a[3]*a[5];
    inv[15]=a[0]*a[5]*a[10]-a[0]*a[6]*a[9]-a[4]*a[1]*a[10]+a[4]*a[2]*a[9]+a[8]*a[1]*a[6]-a[8]*a[2]*a[5];
    float det=a[0]*inv[0]+a[1]*inv[4]+a[2]*inv[8]+a[3]*inv[12];
    if (std::fabs(det)<1e-20f) return Mat4f::identity();
    Mat4f r; for (int i=0;i<16;i++) r.m[i]=inv[i]/det; return r;
}
