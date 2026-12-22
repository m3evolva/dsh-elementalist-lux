// Elementalist Lux 1.2.1 — independent Vulkan capability enumeration.
// Uses the loader dynamically and official current Khronos headers only.
// No logical device is created yet; extension/feature reporting is explicit.
#define VK_NO_PROTOTYPES
#include <vulkan/vulkan.h>
#include <windows.h>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

static std::string escape(const char* s) {
 std::string o; if (!s) return o;
 for (; *s; ++s) { unsigned char c = (unsigned char)*s; if (c == '\\' || c == '"') { o += '\\'; o += (char)c; } else if (c >= 32 && c < 127) o += (char)c; else if (c == '\n' || c == '\r' || c == '\t') o += ' '; }
 return o;
}
static bool hasExt(const std::vector<VkExtensionProperties>& list, const char* name) {
 for (const auto& e : list) if (std::strcmp(e.extensionName, name) == 0) return true;
 return false;
}
static std::string ver(uint32_t v) {
 char b[64]; std::snprintf(b, sizeof(b), "%u.%u.%u", VK_API_VERSION_MAJOR(v), VK_API_VERSION_MINOR(v), VK_API_VERSION_PATCH(v)); return b;
}

int main() {
 HMODULE loader = LoadLibraryW(L"vulkan-1.dll");
 if (!loader) { std::puts("{\"schema\":1,\"kind\":\"lux-vulkan-probe\",\"error\":\"no-vulkan-loader\"}"); return 2; }
 auto getInstanceProc = (PFN_vkGetInstanceProcAddr)GetProcAddress(loader, "vkGetInstanceProcAddr");
 auto enumerateVersion = (PFN_vkEnumerateInstanceVersion)GetProcAddress(loader, "vkEnumerateInstanceVersion");
 if (!getInstanceProc) { std::puts("{\"schema\":1,\"kind\":\"lux-vulkan-probe\",\"error\":\"no-loader-entry\"}"); return 3; }
 uint32_t loaderVersion = VK_API_VERSION_1_0;
 if (enumerateVersion) enumerateVersion(&loaderVersion);
 auto createInstance = (PFN_vkCreateInstance)getInstanceProc(nullptr, "vkCreateInstance");
 auto enumInstanceExt = (PFN_vkEnumerateInstanceExtensionProperties)getInstanceProc(nullptr, "vkEnumerateInstanceExtensionProperties");
 if (!createInstance) { std::puts("{\"schema\":1,\"kind\":\"lux-vulkan-probe\",\"error\":\"no-vkCreateInstance\"}"); return 4; }
 uint32_t instanceExtCount = 0;
 if (enumInstanceExt) enumInstanceExt(nullptr, &instanceExtCount, nullptr);
 VkApplicationInfo app{VK_STRUCTURE_TYPE_APPLICATION_INFO};
 app.pApplicationName = "Elementalist Lux capability probe"; app.applicationVersion = 1;
 app.pEngineName = "Elementalist-Lux-Native"; app.engineVersion = 1;
 app.apiVersion = loaderVersion >= VK_API_VERSION_1_3 ? VK_API_VERSION_1_3 : loaderVersion;
 VkInstanceCreateInfo ici{VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO};
 ici.pApplicationInfo = &app;
 VkInstance instance = VK_NULL_HANDLE;
 VkResult createResult = createInstance(&ici, nullptr, &instance);
 if (createResult != VK_SUCCESS || !instance) {
  std::printf("{\"schema\":1,\"kind\":\"lux-vulkan-probe\",\"loaderVersion\":\"%s\",\"error\":\"vkCreateInstance\",\"vkResult\":%d}\n", ver(loaderVersion).c_str(), (int)createResult); return 5;
 }
 auto enumPhysical = (PFN_vkEnumeratePhysicalDevices)getInstanceProc(instance, "vkEnumeratePhysicalDevices");
 auto getProps2 = (PFN_vkGetPhysicalDeviceProperties2)getInstanceProc(instance, "vkGetPhysicalDeviceProperties2");
 auto getFeatures2 = (PFN_vkGetPhysicalDeviceFeatures2)getInstanceProc(instance, "vkGetPhysicalDeviceFeatures2");
 auto enumDeviceExt = (PFN_vkEnumerateDeviceExtensionProperties)getInstanceProc(instance, "vkEnumerateDeviceExtensionProperties");
 auto getMemory = (PFN_vkGetPhysicalDeviceMemoryProperties)getInstanceProc(instance, "vkGetPhysicalDeviceMemoryProperties");
 auto getQueues = (PFN_vkGetPhysicalDeviceQueueFamilyProperties)getInstanceProc(instance, "vkGetPhysicalDeviceQueueFamilyProperties");
 uint32_t deviceCount = 0;
 enumPhysical(instance, &deviceCount, nullptr);
 std::vector<VkPhysicalDevice> devices(deviceCount);
 if (deviceCount) enumPhysical(instance, &deviceCount, devices.data());
 std::printf("{\"schema\":1,\"kind\":\"lux-vulkan-probe\",\"loaderVersion\":\"%s\",\"instanceApi\":\"%s\",\"instanceExtensionCount\":%u,\"devices\":[", ver(loaderVersion).c_str(), ver(app.apiVersion).c_str(), instanceExtCount);
 for (uint32_t di = 0; di < deviceCount; ++di) {
  VkPhysicalDeviceProperties2 props{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_PROPERTIES_2};
  VkPhysicalDeviceDriverProperties driver{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_DRIVER_PROPERTIES};
  props.pNext = &driver;
  getProps2(devices[di], &props);
  std::vector<VkExtensionProperties> exts;
  uint32_t n = 0; enumDeviceExt(devices[di], nullptr, &n, nullptr);
  exts.resize(n); if (n) enumDeviceExt(devices[di], nullptr, &n, exts.data());
  bool accel = hasExt(exts, VK_KHR_ACCELERATION_STRUCTURE_EXTENSION_NAME);
  bool rtpipe = hasExt(exts, VK_KHR_RAY_TRACING_PIPELINE_EXTENSION_NAME);
  bool deferred = hasExt(exts, VK_KHR_DEFERRED_HOST_OPERATIONS_EXTENSION_NAME);
  bool bdaExt = hasExt(exts, VK_KHR_BUFFER_DEVICE_ADDRESS_EXTENSION_NAME);
  bool rayQuery = hasExt(exts, VK_KHR_RAY_QUERY_EXTENSION_NAME);
  bool swap = hasExt(exts, VK_KHR_SWAPCHAIN_EXTENSION_NAME);
  VkPhysicalDeviceAccelerationStructureFeaturesKHR asFeature{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_ACCELERATION_STRUCTURE_FEATURES_KHR};
  VkPhysicalDeviceRayTracingPipelineFeaturesKHR rtFeature{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_RAY_TRACING_PIPELINE_FEATURES_KHR};
  VkPhysicalDeviceBufferDeviceAddressFeatures bdaFeature{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_BUFFER_DEVICE_ADDRESS_FEATURES};
  VkPhysicalDeviceFeatures2 features{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_FEATURES_2};
  bool queriedFeatures = false;
  if (accel && rtpipe && getFeatures2) {
   features.pNext = &asFeature; asFeature.pNext = &rtFeature; rtFeature.pNext = &bdaFeature;
   getFeatures2(devices[di], &features); queriedFeatures = true;
  }
  uint32_t queueCount = 0; getQueues(devices[di], &queueCount, nullptr);
  std::vector<VkQueueFamilyProperties> families(queueCount); if (queueCount) getQueues(devices[di], &queueCount, families.data());
  bool graphicsQueue = false, computeQueue = false;
  for (const auto& f : families) { if (f.queueFlags & VK_QUEUE_GRAPHICS_BIT) graphicsQueue = true; if (f.queueFlags & VK_QUEUE_COMPUTE_BIT) computeQueue = true; }
  VkPhysicalDeviceMemoryProperties mem{}; getMemory(devices[di], &mem);
  unsigned long long deviceLocal = 0;
  for (uint32_t h = 0; h < mem.memoryHeapCount; ++h) if (mem.memoryHeaps[h].flags & VK_MEMORY_HEAP_DEVICE_LOCAL_BIT) deviceLocal += mem.memoryHeaps[h].size;
  if (di) std::printf(",");
  std::printf("{\"index\":%u,\"name\":\"%s\",\"apiVersion\":\"%s\",\"vendorId\":%u,\"deviceId\":%u,\"deviceType\":%d,\"driverName\":\"%s\",\"driverInfo\":\"%s\",\"driverId\":%d,\"deviceLocalMemory\":%llu,\"queueFamilies\":%u,\"graphicsQueue\":%s,\"computeQueue\":%s,\"extensions\":{\"count\":%u,\"swapchain\":%s,\"accelerationStructure\":%s,\"rayTracingPipeline\":%s,\"deferredHostOperations\":%s,\"bufferDeviceAddress\":%s,\"rayQuery\":%s},\"rayTracingFeaturesQueried\":%s,\"features\":{\"accelerationStructure\":%s,\"rayTracingPipeline\":%s,\"bufferDeviceAddress\":%s},\"rayTracingExtensionSet\":%s}",
   di, escape(props.properties.deviceName).c_str(), ver(props.properties.apiVersion).c_str(), props.properties.vendorID, props.properties.deviceID, (int)props.properties.deviceType,
   escape(driver.driverName).c_str(), escape(driver.driverInfo).c_str(), (int)driver.driverID, deviceLocal, queueCount, graphicsQueue ? "true" : "false", computeQueue ? "true" : "false", (unsigned)exts.size(), swap ? "true" : "false", accel ? "true" : "false", rtpipe ? "true" : "false", deferred ? "true" : "false", bdaExt ? "true" : "false", rayQuery ? "true" : "false",
   queriedFeatures ? "true" : "false", (queriedFeatures && asFeature.accelerationStructure) ? "true" : "false", (queriedFeatures && rtFeature.rayTracingPipeline) ? "true" : "false", (queriedFeatures && bdaFeature.bufferDeviceAddress) ? "true" : "false",
   (accel && rtpipe && deferred && bdaExt) ? "true" : "false");
 }
 std::printf("]}\n");
 auto destroyInstance = (PFN_vkDestroyInstance)getInstanceProc(instance, "vkDestroyInstance"); if (destroyInstance) destroyInstance(instance, nullptr);
 FreeLibrary(loader);
 return deviceCount ? 0 : 6;
}
