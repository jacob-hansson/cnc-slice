import { ToolbarTop } from './components/ToolbarTop';
import { SidebarLeft } from './components/SidebarLeft';
import { SidebarRight } from './components/SidebarRight';
import { Viewport3D } from './components/Viewport3D';
import { StatusBar } from './components/StatusBar';
import { ExportModal } from './components/ExportModal';
import { ImportOrientView } from './components/ImportOrientView';
import { StockSetupView } from './components/StockSetupView';
import { ToolLibraryView } from './components/ToolLibraryView';
import { MaterialLibraryView } from './components/MaterialLibraryView';
import { MachineProfileView } from './components/MachineProfileView';
import { CncControlView } from './components/CncControlView';
import { MissingProfileModal } from './components/MissingProfileModal';
import { useCncStore } from './store/useCncStore';

export default function App() {
  const activeWorkspace = useCncStore((s) => s.activeWorkspace);

  return (
    <div className="flex flex-col w-screen h-screen bg-zinc-950 text-zinc-100 overflow-hidden">
      <ToolbarTop />
      {activeWorkspace === 'import' ? (
        <ImportOrientView />
      ) : activeWorkspace === 'stock' ? (
        <StockSetupView />
      ) : activeWorkspace === 'tools' ? (
        <ToolLibraryView />
      ) : activeWorkspace === 'materials' ? (
        <MaterialLibraryView />
      ) : activeWorkspace === 'machine' ? (
        <MachineProfileView />
      ) : activeWorkspace === 'control' ? (
        <CncControlView />
      ) : (
        <main className="flex flex-1 min-h-0">
          <SidebarLeft />
          <Viewport3D />
          <SidebarRight />
        </main>
      )}
      <StatusBar />
      <ExportModal />
      <MissingProfileModal />
    </div>
  );
}
