// Elementalist Lux 1.2.1 — read-only D3D12 / DXR hardware capability probe.
// This tool creates D3D12 devices and queries raytracing tiers. It does not
// render the pet or modify the stable installation. Output is one JSON line.
#include <windows.h>
#include <wrl/client.h>
#include <d3d12.h>
#include <dxgi1_6.h>
#include <cstdio>
#include <string>
#include <vector>

#pragma comment(lib, "d3d12.lib")
#pragma comment(lib, "dxgi.lib")

using Microsoft::WRL::ComPtr;

static std::string utf8(const wchar_t* s) {
 char buffer[1024];
 int n = WideCharToMultiByte(CP_UTF8, 0, s, -1, buffer, 1024, nullptr, nullptr);
 if (n <= 0) return "";
 std::string a;
 for (int i = 0; i < n - 1; ++i) {
  unsigned char c = (unsigned char)buffer[i];
  if (c == '\\' || c == '"') { a += '\\'; a += (char)c; }
  else if (c == '\n' || c == '\r' || c == '\t') a += ' ';
  else a += (char)c;
 }
 return a;
}

static const char* tierName(D3D12_RAYTRACING_TIER t) {
 switch (t) {
  case D3D12_RAYTRACING_TIER_NOT_SUPPORTED: return "not-supported";
  case D3D12_RAYTRACING_TIER_1_0: return "1.0";
  case D3D12_RAYTRACING_TIER_1_1: return "1.1";
  case D3D12_RAYTRACING_TIER_1_2: return "1.2";
  default: return "unknown-newer";
 }
}

static const char* featureLevelName(D3D_FEATURE_LEVEL level) {
 switch (level) {
  case D3D_FEATURE_LEVEL_12_2: return "12_2";
  case D3D_FEATURE_LEVEL_12_1: return "12_1";
  case D3D_FEATURE_LEVEL_12_0: return "12_0";
  case D3D_FEATURE_LEVEL_11_1: return "11_1";
  case D3D_FEATURE_LEVEL_11_0: return "11_0";
  default: return "lower";
 }
}

static const char* meshShaders(D3D12_MESH_SHADER_TIER tier) {
 switch (tier) {
  case D3D12_MESH_SHADER_TIER_NOT_SUPPORTED: return "not-supported";
  case D3D12_MESH_SHADER_TIER_1: return "1";
  default: return "unknown";
 }
}

int main() {
 ComPtr<IDXGIFactory4> factory;
 HRESULT factoryResult = CreateDXGIFactory2(0, IID_PPV_ARGS(&factory));
 if (FAILED(factoryResult)) {
  std::printf("{\"schema\":1,\"error\":\"CreateDXGIFactory2\",\"hr\":\"0x%08lx\"}\n", (unsigned long)factoryResult);
  return 2;
 }
 std::printf("{\"schema\":1,\"kind\":\"lux-dxr-probe\",\"adapters\":[");
 UINT index = 0, emitted = 0;
 while (true) {
  ComPtr<IDXGIAdapter1> adapter;
  if (factory->EnumAdapters1(index, &adapter) == DXGI_ERROR_NOT_FOUND) break;
  ++index;
  DXGI_ADAPTER_DESC1 desc{};
  adapter->GetDesc1(&desc);
  bool software = (desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE) != 0;

  ComPtr<ID3D12Device> device;
  D3D_FEATURE_LEVEL level = D3D_FEATURE_LEVEL_12_0;
  HRESULT deviceResult = D3D12CreateDevice(adapter.Get(), level, IID_PPV_ARGS(&device));
  if (FAILED(deviceResult)) {
   level = D3D_FEATURE_LEVEL_11_0;
   device.Reset();
   deviceResult = D3D12CreateDevice(adapter.Get(), level, IID_PPV_ARGS(&device));
  }
  bool d3d12 = SUCCEEDED(deviceResult) && device;
  D3D12_RAYTRACING_TIER rayTier = D3D12_RAYTRACING_TIER_NOT_SUPPORTED;
  D3D12_MESH_SHADER_TIER meshTier = D3D12_MESH_SHADER_TIER_NOT_SUPPORTED;
  bool uma = false, cacheCoherentUma = false, optionsQueried = false;
  if (d3d12) {
   D3D12_FEATURE_DATA_D3D12_OPTIONS5 options5{};
   if (SUCCEEDED(device->CheckFeatureSupport(D3D12_FEATURE_D3D12_OPTIONS5, &options5, sizeof(options5)))) {
    rayTier = options5.RaytracingTier;
    optionsQueried = true;
   }
   D3D12_FEATURE_DATA_D3D12_OPTIONS7 options7{};
   if (SUCCEEDED(device->CheckFeatureSupport(D3D12_FEATURE_D3D12_OPTIONS7, &options7, sizeof(options7)))) {
    meshTier = options7.MeshShaderTier;
   }
   D3D12_FEATURE_DATA_ARCHITECTURE architecture{};
   if (SUCCEEDED(device->CheckFeatureSupport(D3D12_FEATURE_ARCHITECTURE, &architecture, sizeof(architecture)))) {
    uma = architecture.UMA != FALSE;
    cacheCoherentUma = architecture.CacheCoherentUMA != FALSE;
   }
  }
  std::string name = utf8(desc.Description);
  if (emitted++) std::printf(",");
  std::printf("{\"index\":%u,\"name\":\"%s\",\"vendorId\":%u,\"deviceId\":%u,\"dedicatedVideoMemory\":%llu,\"sharedSystemMemory\":%llu,\"software\":%s,\"dxgiFlags\":%u,\"d3d12\":%s,\"featureLevel\":\"%s\",\"d3d12Hr\":\"0x%08lx\",\"raytracingTier\":\"%s\",\"raytracingTierValue\":%d,\"raytracingSupported\":%s,\"hardwareRaytracing\":%s,\"optionsQueried\":%s,\"meshShaderTier\":\"%s\",\"uma\":%s,\"cacheCoherentUma\":%s}",
   index - 1, name.c_str(), desc.VendorId, desc.DeviceId,
   (unsigned long long)desc.DedicatedVideoMemory, (unsigned long long)desc.SharedSystemMemory,
   software ? "true" : "false", desc.Flags, d3d12 ? "true" : "false", featureLevelName(level),
   (unsigned long)deviceResult, tierName(rayTier), (int)rayTier,
   rayTier >= D3D12_RAYTRACING_TIER_1_0 ? "true" : "false",
   (rayTier >= D3D12_RAYTRACING_TIER_1_0 && !software) ? "true" : "false", optionsQueried ? "true" : "false",
   meshShaders(meshTier), uma ? "true" : "false", cacheCoherentUma ? "true" : "false");
 }
 std::printf("]}\n");
 return emitted ? 0 : 3;
}
