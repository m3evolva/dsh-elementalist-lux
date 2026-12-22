// Elementalist Lux 1.2.1 — independent native OpenGL/WGL capability probe.
// Creates a tiny hidden window/context, reports the driver strings and runs a
// clear/readback smoke. It is not the Lux character renderer.
#include <windows.h>
#include <GL/gl.h>
#include <cstdio>
#include <string>
#include <vector>

#pragma comment(lib, "opengl32.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "gdi32.lib")

typedef const char* (WINAPI* PFNWGLGETEXTENSIONSSTRINGARB)(HDC);
typedef BOOL (WINAPI* PFNWGLENUMGPUSNV)(UINT, void**);
typedef BOOL (WINAPI* PFNWGLENUMGPUDEVICESNV)(void*, UINT, void**);
struct GPU_DEVICE_NV { DWORD cb; WCHAR DeviceName[32]; WCHAR DeviceString[128]; DWORD Flags; RECT rcVirtualScreen; };
typedef const GLubyte* (APIENTRY* PFNGLGETSTRINGI_LOCAL)(GLenum, GLuint);
typedef void (APIENTRY* PFNGLGETINTEGERV_LOCAL)(GLenum, GLint*);
typedef GLuint (APIENTRY* FnCreateShader)(GLenum);typedef void (APIENTRY* FnShaderSource)(GLuint,GLsizei,const char*const*,const GLint*);typedef void (APIENTRY* FnCompileShader)(GLuint);typedef void (APIENTRY* FnGetShaderiv)(GLuint,GLenum,GLint*);typedef GLuint (APIENTRY* FnCreateProgram)(void);typedef void (APIENTRY* FnAttachShader)(GLuint,GLuint);typedef void (APIENTRY* FnLinkProgram)(GLuint);typedef void (APIENTRY* FnGetProgramiv)(GLuint,GLenum,GLint*);typedef void (APIENTRY* FnUseProgram)(GLuint);typedef void (APIENTRY* FnGenVertexArrays)(GLsizei,GLuint*);typedef void (APIENTRY* FnBindVertexArray)(GLuint);typedef void (APIENTRY* FnDrawArrays)(GLenum,GLint,GLsizei);typedef void (APIENTRY* FnDeleteShader)(GLuint);typedef void (APIENTRY* FnDeleteProgram)(GLuint);
#ifndef GL_NUM_EXTENSIONS
#define GL_NUM_EXTENSIONS 0x821D
#endif
#ifndef GL_SHADING_LANGUAGE_VERSION
#define GL_SHADING_LANGUAGE_VERSION 0x8B8C
#endif
#ifndef GL_MAX_VERTEX_UNIFORM_COMPONENTS
#define GL_MAX_VERTEX_UNIFORM_COMPONENTS 0x8B4A
#endif
#ifndef GL_VERTEX_SHADER
#define GL_VERTEX_SHADER 0x8B31
#define GL_FRAGMENT_SHADER 0x8B30
#define GL_LINK_STATUS 0x8B82
#endif

static std::string escape(const char* s) {
 std::string out;
 if (!s) return out;
 for (; *s; ++s) {
  unsigned char c = (unsigned char)*s;
  if (c == '\\' || c == '"') { out += '\\'; out += (char)c; }
  else if (c == '\n' || c == '\r' || c == '\t') out += ' ';
  else if (c >= 32 && c < 127) out += (char)c;
 }
 return out;
}
static std::string narrow(const wchar_t* s) {
 char b[1024]; int n = WideCharToMultiByte(CP_UTF8, 0, s, -1, b, sizeof(b), nullptr, nullptr);
 return n > 1 ? std::string(b, n - 1) : std::string();
}
static bool has(const std::string& s, const char* needle) { return s.find(needle) != std::string::npos; }

int main() {
 WNDCLASSEXW wc{sizeof(wc)};
 wc.lpfnWndProc = DefWindowProcW;
 wc.hInstance = GetModuleHandleW(nullptr);
 wc.lpszClassName = L"LuxNativeGLProbeWindow";
 if (!RegisterClassExW(&wc)) { std::puts("{\"schema\":1,\"kind\":\"lux-gl-probe\",\"error\":\"RegisterClass\"}"); return 2; }
 HWND window = CreateWindowExW(0, wc.lpszClassName, L"Lux GL probe", WS_POPUP | WS_DISABLED, 0, 0, 32, 32, nullptr, nullptr, wc.hInstance, nullptr);
 if (!window) { std::puts("{\"schema\":1,\"kind\":\"lux-gl-probe\",\"error\":\"CreateWindow\"}"); return 3; }
 HDC dc = GetDC(window);
 PIXELFORMATDESCRIPTOR pfd{};
 pfd.nSize = sizeof(pfd); pfd.nVersion = 1;
 pfd.dwFlags = PFD_DRAW_TO_WINDOW | PFD_SUPPORT_OPENGL | PFD_DOUBLEBUFFER;
 pfd.iPixelType = PFD_TYPE_RGBA; pfd.cColorBits = 32; pfd.cAlphaBits = 8; pfd.iLayerType = PFD_MAIN_PLANE;
 int format = ChoosePixelFormat(dc, &pfd);
 if (!format || !SetPixelFormat(dc, format, &pfd)) { std::puts("{\"schema\":1,\"kind\":\"lux-gl-probe\",\"error\":\"SetPixelFormat\"}"); return 4; }
 HGLRC rc = wglCreateContext(dc);
 if (!rc || !wglMakeCurrent(dc, rc)) { std::puts("{\"schema\":1,\"kind\":\"lux-gl-probe\",\"error\":\"wglCreateContext\"}"); return 5; }
 const char* vendor = (const char*)glGetString(GL_VENDOR);
 const char* renderer = (const char*)glGetString(GL_RENDERER);
 const char* version = (const char*)glGetString(GL_VERSION);
 const char* glsl = (const char*)glGetString(GL_SHADING_LANGUAGE_VERSION);
 int major = 0, minor = 0;
 if (version) std::sscanf(version, "%d.%d", &major, &minor);
 std::string extensions;
 PFNWGLGETEXTENSIONSSTRINGARB getWglExtensions = (PFNWGLGETEXTENSIONSSTRINGARB)wglGetProcAddress("wglGetExtensionsStringARB");
 if (getWglExtensions) { const char* e = getWglExtensions(dc); if (e) extensions = e; }
 std::string glExt;
 GLint extCount = 0;
 if (major > 2) {
  auto getGlExtensions = (PFNGLGETSTRINGI_LOCAL)wglGetProcAddress("glGetStringi");
  if (getGlExtensions) {
   glGetIntegerv(GL_NUM_EXTENSIONS, &extCount);
   for (GLint i = 0; i < extCount; ++i) { const char* s = (const char*)getGlExtensions(GL_EXTENSIONS, (GLuint)i); if (s) { glExt += s; glExt += ' '; } }
  }
 }
 GLint maxTexture = 0, maxUniform = 0;
 glGetIntegerv(GL_MAX_TEXTURE_SIZE, &maxTexture);
 glGetIntegerv(GL_MAX_VERTEX_UNIFORM_COMPONENTS, &maxUniform);
 // Native raster smoke: clear to known RGBA and read back the presented buffer.
 glViewport(0, 0, 32, 32);
 glClearColor(0.25f, 0.5f, 0.75f, 1.0f);
 glClear(GL_COLOR_BUFFER_BIT);
 glFinish();
 SwapBuffers(dc);
 glReadBuffer(GL_FRONT);
 unsigned char pixel[4] = {0, 0, 0, 0};
 glReadPixels(16, 16, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, pixel);
 GLenum error = glGetError();
 bool passed = pixel[0] >= 62 && pixel[0] <= 66 && pixel[1] >= 126 && pixel[1] <= 130 && pixel[2] >= 189 && pixel[2] <= 193 && pixel[3] >= 253;
 // Native GLSL 330 shader/draw/readback smoke (no geometry buffer needed).
 auto addr=[](const char* n){return (void*)wglGetProcAddress(n);};
 FnCreateShader fCreateShader=(FnCreateShader)addr("glCreateShader");FnShaderSource fShaderSource=(FnShaderSource)addr("glShaderSource");FnCompileShader fCompileShader=(FnCompileShader)addr("glCompileShader");FnGetShaderiv fGetShaderiv=(FnGetShaderiv)addr("glGetShaderiv");FnCreateProgram fCreateProgram=(FnCreateProgram)addr("glCreateProgram");FnAttachShader fAttachShader=(FnAttachShader)addr("glAttachShader");FnLinkProgram fLinkProgram=(FnLinkProgram)addr("glLinkProgram");FnGetProgramiv fGetProgramiv=(FnGetProgramiv)addr("glGetProgramiv");FnUseProgram fUseProgram=(FnUseProgram)addr("glUseProgram");FnGenVertexArrays fGenVertexArrays=(FnGenVertexArrays)addr("glGenVertexArrays");FnBindVertexArray fBindVertexArray=(FnBindVertexArray)addr("glBindVertexArray");FnDrawArrays fDrawArrays=(FnDrawArrays)addr("glDrawArrays");FnDeleteShader fDeleteShader=(FnDeleteShader)addr("glDeleteShader");FnDeleteProgram fDeleteProgram=(FnDeleteProgram)addr("glDeleteProgram");
 bool shaderPassed=false;unsigned char sp[4]={0,0,0,0};unsigned shaderError=0;
 if(fCreateShader&&fShaderSource&&fCompileShader&&fGetShaderiv&&fCreateProgram&&fAttachShader&&fLinkProgram&&fGetProgramiv&&fUseProgram&&fGenVertexArrays&&fBindVertexArray&&fDrawArrays){
  const char* vs="#version 330 core\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0.,1.);}";
  const char* fs="#version 330 core\nout vec4 c;void main(){c=vec4(.9,.6,.2,1.);}";
  GLuint v=fCreateShader(GL_VERTEX_SHADER),f=fCreateShader(GL_FRAGMENT_SHADER),pr=fCreateProgram();fShaderSource(v,1,&vs,nullptr);fShaderSource(f,1,&fs,nullptr);fCompileShader(v);fCompileShader(f);fAttachShader(pr,v);fAttachShader(pr,f);fLinkProgram(pr);GLint ok=0;fGetProgramiv(pr,GL_LINK_STATUS,&ok);
  if(ok){GLuint vao=0;fGenVertexArrays(1,&vao);fBindVertexArray(vao);fUseProgram(pr);fDrawArrays(GL_TRIANGLES,0,3);glFinish();glReadBuffer(GL_BACK);glReadPixels(16,16,1,1,GL_RGBA,GL_UNSIGNED_BYTE,sp);shaderError=(unsigned)glGetError();shaderPassed=sp[0]>=227&&sp[0]<=232&&sp[1]>=150&&sp[1]<=156&&sp[2]>=48&&sp[2]<=54&&sp[3]>=253;}
  if(fDeleteProgram)fDeleteProgram(pr);if(fDeleteShader){fDeleteShader(v);fDeleteShader(f);}
 }
 std::printf("{\"schema\":1,\"kind\":\"lux-gl-probe\",\"vendor\":\"%s\",\"renderer\":\"%s\",\"version\":\"%s\",\"glsl\":\"%s\",\"versionMajor\":%d,\"versionMinor\":%d,\"hardwareAccelerated\":%s,\"maxTextureSize\":%d,\"maxVertexUniformComponents\":%d,\"extensions\":{\"computeShader\":%s,\"compute42Cl\":%s,\"geometryShader\":%s,\"tessellationShader\":%s,\"directStateAccess\":%s,\"debugOutput\":%s,\"bindless\":%s,\"nvGpuAffinity\":%s,\"swapControlTear\":%s,\"extCount\":%d},\"clearTest\":{\"expected\":[64,128,191,255],\"actual\":[%u,%u,%u,%u],\"glError\":%u,\"passed\":%s},\"shaderTest\":{\"expected\":[230,153,51,255],\"actual\":[%u,%u,%u,%u],\"glError\":%u,\"passed\":%s}}\n",
  escape(vendor).c_str(), escape(renderer).c_str(), escape(version).c_str(), escape(glsl).c_str(), major, minor,
  (!renderer || !has(renderer, "GDI Generic") && !has(renderer, "Microsoft") && !has(renderer, "llvmpipe")) ? "true" : "false",
  (int)maxTexture, (int)maxUniform,
  (major >= 4 && minor >= 3) || has(glExt, "GL_ARB_compute_shader") ? "true" : "false",
  (major > 4 || (major == 4 && minor >= 2)) ? "true" : "false",
  (major >= 3 && minor >= 2) || has(glExt, "GL_ARB_geometry_shader4") ? "true" : "false",
  (major >= 4) || has(glExt, "GL_ARB_tessellation_shader") ? "true" : "false",
  (major > 4 || (major == 4 && minor >= 5) || has(glExt, "GL_ARB_direct_state_access")) ? "true" : "false",
  (major > 4 || (major == 4 && minor >= 3) || has(glExt, "GL_KHR_debug") || has(glExt, "GL_ARB_debug_output")) ? "true" : "false",
  has(glExt, "GL_ARB_bindless_texture") ? "true" : "false",
  has(extensions, "WGL_NV_gpu_affinity") ? "true" : "false",
  has(extensions, "WGL_EXT_swap_control_tear") ? "true" : "false",
  (int)extCount, pixel[0], pixel[1], pixel[2], pixel[3], (unsigned)error, passed ? "true" : "false", sp[0], sp[1], sp[2], sp[3], shaderError, shaderPassed ? "true" : "false");
 wglMakeCurrent(nullptr, nullptr); wglDeleteContext(rc); ReleaseDC(window, dc); DestroyWindow(window); UnregisterClassW(wc.lpszClassName, wc.hInstance);
 return passed && shaderPassed ? 0 : 6;
}
