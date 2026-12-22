// Native renderer scaffold: real D3D12 device/queue/command list, RTV clear,
// resource barrier, readback and fence. No WebGL, Canvas2D or CPU projection.
// This validates the first native frame substrate only; Lux geometry and RT are not implemented here.
#include <d3d12.h>
#include <dxgi1_6.h>
#include <wrl/client.h>
#include <cstdio>
#include <cstring>
using Microsoft::WRL::ComPtr;
static void wait(ID3D12CommandQueue* q, ID3D12Fence* f, UINT64& value, HANDLE ev){q->Signal(f,++value);if(f->GetCompletedValue()<value){f->SetEventOnCompletion(value,ev);WaitForSingleObject(ev,10000);}}
int main(){
 ComPtr<IDXGIFactory6> factory;if(FAILED(CreateDXGIFactory2(0,IID_PPV_ARGS(&factory))))return 1;
 ComPtr<IDXGIAdapter1> adapter;for(UINT i=0;factory->EnumAdapters1(i,&adapter)==S_OK;i++){DXGI_ADAPTER_DESC1 d;adapter->GetDesc1(&d);if((d.Flags&DXGI_ADAPTER_FLAG_SOFTWARE)==0&&d.VendorId==0x10de)break;adapter.Reset();}
 if(!adapter)return 2;
 ComPtr<ID3D12Device> device;if(FAILED(D3D12CreateDevice(adapter.Get(),D3D_FEATURE_LEVEL_12_0,IID_PPV_ARGS(&device))))return 3;
 D3D12_COMMAND_QUEUE_DESC qd{};qd.Type=D3D12_COMMAND_LIST_TYPE_DIRECT;ComPtr<ID3D12CommandQueue> queue;if(FAILED(device->CreateCommandQueue(&qd,IID_PPV_ARGS(&queue))))return 4;
 ComPtr<ID3D12CommandAllocator> alloc;if(FAILED(device->CreateCommandAllocator(D3D12_COMMAND_LIST_TYPE_DIRECT,IID_PPV_ARGS(&alloc))))return 5;
 ComPtr<ID3D12GraphicsCommandList> cmd;if(FAILED(device->CreateCommandList(0,D3D12_COMMAND_LIST_TYPE_DIRECT,alloc.Get(),nullptr,IID_PPV_ARGS(&cmd))))return 6;
 const UINT W=64,H=64;D3D12_HEAP_PROPERTIES hp{};hp.Type=D3D12_HEAP_TYPE_DEFAULT;hp.CreationNodeMask=1;hp.VisibleNodeMask=1;D3D12_RESOURCE_DESC rd{};rd.Dimension=D3D12_RESOURCE_DIMENSION_TEXTURE2D;rd.Width=W;rd.Height=H;rd.DepthOrArraySize=1;rd.MipLevels=1;rd.Format=DXGI_FORMAT_R8G8B8A8_UNORM;rd.SampleDesc.Count=1;rd.Flags=D3D12_RESOURCE_FLAG_ALLOW_RENDER_TARGET;
 D3D12_CLEAR_VALUE cv{};cv.Format=DXGI_FORMAT_R8G8B8A8_UNORM;cv.Color[0]=.9f;cv.Color[1]=.6f;cv.Color[2]=.2f;cv.Color[3]=1.f;ComPtr<ID3D12Resource> rt;if(FAILED(device->CreateCommittedResource(&hp,D3D12_HEAP_FLAG_NONE,&rd,D3D12_RESOURCE_STATE_RENDER_TARGET,&cv,IID_PPV_ARGS(&rt))))return 7;
 D3D12_RESOURCE_DESC readDesc{};readDesc.Dimension=D3D12_RESOURCE_DIMENSION_BUFFER;readDesc.Width=16384;readDesc.Height=1;readDesc.DepthOrArraySize=1;readDesc.MipLevels=1;readDesc.Format=DXGI_FORMAT_UNKNOWN;readDesc.SampleDesc.Count=1;readDesc.Layout=D3D12_TEXTURE_LAYOUT_ROW_MAJOR;D3D12_HEAP_PROPERTIES rhp{};rhp.Type=D3D12_HEAP_TYPE_READBACK;rhp.CreationNodeMask=1;rhp.VisibleNodeMask=1;ComPtr<ID3D12Resource> read;HRESULT hrRead=device->CreateCommittedResource(&rhp,D3D12_HEAP_FLAG_NONE,&readDesc,D3D12_RESOURCE_STATE_COPY_DEST,nullptr,IID_PPV_ARGS(&read));if(FAILED(hrRead)){printf("{\\\"stage\\\":\\\"readback_alloc\\\",\\\"hr\\\":%08X}\\n",(unsigned)hrRead);return 8;}
 D3D12_DESCRIPTOR_HEAP_DESC hd{};hd.NumDescriptors=1;hd.Type=D3D12_DESCRIPTOR_HEAP_TYPE_RTV;ComPtr<ID3D12DescriptorHeap> heap;if(FAILED(device->CreateDescriptorHeap(&hd,IID_PPV_ARGS(&heap))))return 9;
 D3D12_CPU_DESCRIPTOR_HANDLE rtv=heap->GetCPUDescriptorHandleForHeapStart();device->CreateRenderTargetView(rt.Get(),nullptr,rtv);
 cmd->ClearRenderTargetView(rtv,cv.Color,0,nullptr);
 D3D12_RESOURCE_BARRIER b{};b.Type=D3D12_RESOURCE_BARRIER_TYPE_TRANSITION;b.Transition.pResource=rt.Get();b.Transition.Subresource=D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES;b.Transition.StateBefore=D3D12_RESOURCE_STATE_RENDER_TARGET;b.Transition.StateAfter=D3D12_RESOURCE_STATE_COPY_SOURCE;cmd->ResourceBarrier(1,&b);
 D3D12_TEXTURE_COPY_LOCATION src{};src.pResource=rt.Get();src.Type=D3D12_TEXTURE_COPY_TYPE_SUBRESOURCE_INDEX;src.SubresourceIndex=0;D3D12_TEXTURE_COPY_LOCATION dst{};dst.pResource=read.Get();dst.Type=D3D12_TEXTURE_COPY_TYPE_PLACED_FOOTPRINT;device->GetCopyableFootprints(&rd,0,1,0,&dst.PlacedFootprint,nullptr,nullptr,nullptr);cmd->CopyTextureRegion(&dst,0,0,0,&src,nullptr);
 if(FAILED(cmd->Close()))return 10;ID3D12CommandList* lists[]={cmd.Get()};queue->ExecuteCommandLists(1,lists);
 HANDLE ev=CreateEventW(nullptr,false,false,nullptr);ComPtr<ID3D12Fence> fence;if(FAILED(device->CreateFence(0,D3D12_FENCE_FLAG_NONE,IID_PPV_ARGS(&fence))))return 11;UINT64 value=0;wait(queue.Get(),fence.Get(),value,ev);
 D3D12_RANGE rr{0,(SIZE_T)dst.PlacedFootprint.Footprint.Width*dst.PlacedFootprint.Footprint.Height*4};unsigned char* p=nullptr;if(FAILED(read->Map(0,&rr,(void**)&p)))return 12;unsigned char px[4];memcpy(px,p,4);D3D12_RANGE wr{0,0};read->Unmap(0,&wr);
 DXGI_ADAPTER_DESC1 desc;adapter->GetDesc1(&desc);int expected[4]={(int)(229.5f),(int)(153.f),(int)(51.f),255};bool ok=true;for(int k=0;k<4;k++)if(px[k]!=expected[k])ok=false;
 printf("{\"backend\":\"d3d12\",\"smoke\":\"clear+barrier+readback\",\"adapter\":\"%ls\",\"vendor\":%u,\"format\":\"RGBA8\",\"width\":%u,\"height\":%u,\"pixel\":[%u,%u,%u,%u],\"passed\":%s,\"luxGeometry\":false,\"rayTracing\":false}\n",desc.Description,desc.VendorId,W,H,px[0],px[1],px[2],px[3],ok?"true":"false");CloseHandle(ev);return ok?0:13;}
