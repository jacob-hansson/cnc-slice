import { ToolbarTop } from './components/ToolbarTop';
import { SidebarLeft } from './components/SidebarLeft';
import { SidebarRight } from './components/SidebarRight';
import { Viewport3D } from './components/Viewport3D';
import { StatusBar } from './components/StatusBar';
import { GcodeModal } from './components/GcodeModal';

export default function App() {
  return (
    <div className="flex flex-col w-screen h-screen bg-zinc-950 text-zinc-100 overflow-hidden">
      <ToolbarTop />
      <main className="flex flex-1 min-h-0">
        <SidebarLeft />
        <Viewport3D />
        <SidebarRight />
      </main>
      <StatusBar />
      <GcodeModal />
    </div>
  );
}
