import { ToolbarTop } from './components/ToolbarTop';
import { SidebarLeft } from './components/SidebarLeft';
import { Viewport3D } from './components/Viewport3D';
import { StatusBar } from './components/StatusBar';

export default function App() {
  return (
    <div className="flex flex-col w-screen h-screen bg-zinc-950 text-zinc-100 overflow-hidden">
      <ToolbarTop />
      <main className="flex flex-1 min-h-0">
        <SidebarLeft />
        <Viewport3D />
      </main>
      <StatusBar />
    </div>
  );
}
