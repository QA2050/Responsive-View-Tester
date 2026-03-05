/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, Component } from 'react';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { 
  Monitor, 
  Smartphone, 
  Tablet, 
  RotateCw, 
  Camera, 
  Search, 
  Plus, 
  X, 
  ChevronRight, 
  Wand2, 
  Maximize2, 
  Minus, 
  ExternalLink,
  RefreshCw,
  Check,
  Download,
  LogIn,
  LogOut,
  Cloud,
  CloudOff,
  Save
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { auth, db } from './firebase';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut,
  User
} from 'firebase/auth';
import { 
  doc, 
  onSnapshot, 
  setDoc, 
  serverTimestamp,
  getDoc
} from 'firebase/firestore';

interface Device {
  id: string;
  name: string;
  width: number;
  height: number;
  type: 'mobile' | 'tablet' | 'desktop';
  isRotated: boolean;
}

const DEFAULT_DEVICES: Device[] = [
  { id: '1', name: 'iPhone 14', width: 390, height: 844, type: 'mobile', isRotated: false },
  { id: '2', name: 'iPad 10th', width: 810, height: 1080, type: 'tablet', isRotated: false },
  { id: '3', name: 'MacBook Air 13', width: 1559, height: 975, type: 'desktop', isRotated: false },
];

class ErrorBoundary extends Component<any, any> {
  state = { hasError: false, error: null };

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      let message = "Something went wrong.";
      try {
        const parsed = JSON.parse(this.state.error.message);
        if (parsed.error) message = `Firestore Error: ${parsed.error}`;
      } catch (e) {
        message = this.state.error.message || message;
      }

      return (
        <div className="flex flex-col items-center justify-center h-screen bg-red-50 p-6 text-center">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center text-red-600 mb-4">
            <X size={32} />
          </div>
          <h2 className="text-2xl font-bold text-red-800 mb-2">Application Error</h2>
          <p className="text-red-600 max-w-md mb-6">{message}</p>
          <button 
            onClick={() => window.location.reload()}
            className="px-6 py-2 bg-red-600 text-white rounded-full font-bold hover:bg-red-700 transition-all"
          >
            Reload Application
          </button>
        </div>
      );
    }

    return (this as any).props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}

function AppContent() {
  const [url, setUrl] = useState('https://wpbrigade.com/');
  const [inputUrl, setInputUrl] = useState('https://wpbrigade.com/');
  const [devices, setDevices] = useState<Device[]>(DEFAULT_DEVICES);
  const [zoom, setZoom] = useState(60);
  const [isAddingDevice, setIsAddingDevice] = useState(false);
  const [isBulkScreenshotModalOpen, setIsBulkScreenshotModalOpen] = useState(false);
  const [selectedDevicesForScreenshot, setSelectedDevicesForScreenshot] = useState<string[]>([]);
  const [screenshotPrompt, setScreenshotPrompt] = useState<{ deviceName: string; defaultFilename: string } | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [customDevice, setCustomDevice] = useState({ name: '', width: '', height: '' });
  
  // Firebase State
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const handleFirestoreError = (error: any, operation: string, path: string) => {
    const errInfo = {
      error: error?.message || String(error),
      operationType: operation,
      path: path,
      authInfo: {
        userId: auth.currentUser?.uid,
        email: auth.currentUser?.email,
        emailVerified: auth.currentUser?.emailVerified,
        isAnonymous: auth.currentUser?.isAnonymous,
        tenantId: auth.currentUser?.tenantId,
        providerInfo: auth.currentUser?.providerData.map(p => ({
          providerId: p.providerId,
          displayName: p.displayName,
          email: p.email,
          photoUrl: p.photoURL
        })) || []
      }
    };
    console.error('Firestore Error:', JSON.stringify(errInfo));
    throw new Error(JSON.stringify(errInfo));
  };

  // Firestore Sync
  useEffect(() => {
    if (!user) {
      return;
    }

    const path = `userConfigs/${user.uid}`;
    const userConfigRef = doc(db, 'userConfigs', user.uid);
    const unsubscribe = onSnapshot(userConfigRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.devices) {
          setDevices(data.devices);
          if (data.lastUpdated) {
            setLastSaved(data.lastUpdated.toDate());
          }
        }
      }
    }, (error) => {
      handleFirestoreError(error, 'get', path);
    });

    return () => unsubscribe();
  }, [user]);

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login error:", error);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setDevices(DEFAULT_DEVICES);
      setLastSaved(null);
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  const saveToCloud = async (currentDevices: Device[]) => {
    if (!user) return;
    setIsSaving(true);
    const path = `userConfigs/${user.uid}`;
    try {
      const userConfigRef = doc(db, 'userConfigs', user.uid);
      await setDoc(userConfigRef, {
        userId: user.uid,
        devices: currentDevices,
        lastUpdated: serverTimestamp()
      }, { merge: true });
      setLastSaved(new Date());
    } catch (error) {
      handleFirestoreError(error, 'write', path);
    } finally {
      setIsSaving(false);
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let formattedUrl = inputUrl.trim();
    if (!formattedUrl.startsWith('http://') && !formattedUrl.startsWith('https://')) {
      formattedUrl = `https://${formattedUrl}`;
    }
    setUrl(formattedUrl);
    setInputUrl(formattedUrl);
  };

  const toggleRotate = (id: string) => {
    const updatedDevices = devices.map(d => 
      d.id === id ? { ...d, isRotated: !d.isRotated } : d
    );
    setDevices(updatedDevices);
    if (user) saveToCloud(updatedDevices);
  };

  const removeDevice = (id: string) => {
    const updatedDevices = devices.filter(d => d.id !== id);
    setDevices(updatedDevices);
    if (user) saveToCloud(updatedDevices);
  };

  const addDevice = (device: Omit<Device, 'id' | 'isRotated'>) => {
    const newDevice: Device = {
      ...device,
      id: Math.random().toString(36).substr(2, 9),
      isRotated: false
    };
    const updatedDevices = [...devices, newDevice];
    setDevices(updatedDevices);
    if (user) saveToCloud(updatedDevices);
    setIsAddingDevice(false);
  };

  const handleCustomDeviceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const width = Number(customDevice.width);
    const height = Number(customDevice.height);
    
    if (!customDevice.name || isNaN(width) || isNaN(height)) return;
    
    let type: 'mobile' | 'tablet' | 'desktop' = 'mobile';
    if (width >= 1024) type = 'desktop';
    else if (width >= 768) type = 'tablet';

    addDevice({
      name: customDevice.name,
      width,
      height,
      type
    });
    
    setCustomDevice({ name: '', width: '', height: '' });
  };

  const handleScreenshotClick = (deviceName: string) => {
    const domain = url.replace('https://', '').replace('http://', '').split('/')[0].replace(/\./g, '-');
    const date = new Date().toISOString().split('T')[0].replace(/-/g, '');
    const defaultFilename = `screenshot-${deviceName.replace(/\s+/g, '-')}-${domain}-${date}.png`;
    setScreenshotPrompt({ deviceName, defaultFilename });
  };

  const confirmScreenshot = async (filename: string) => {
    if (!screenshotPrompt) return;
    setIsCapturing(true);
    
    try {
      const device = devices.find(d => d.name === screenshotPrompt.deviceName);
      const width = device ? (device.isRotated ? device.height : device.width) : 1280;
      const height = device ? (device.isRotated ? device.width : device.height) : 800;

      const response = await fetch(`/api/screenshot?url=${encodeURIComponent(url)}&width=${width}&height=${height}`);
      
      if (!response.ok) throw new Error('Failed to capture');
      
      const blob = await response.blob();
      saveAs(blob, filename);
      setScreenshotPrompt(null);
    } catch (error) {
      console.error("Screenshot error:", error);
      alert("Failed to capture real screenshot. This might be due to service limits or the website blocking automated captures.");
    } finally {
      setIsCapturing(false);
    }
  };

  const rotateAll = () => {
    setDevices(prev => prev.map(d => ({ ...d, isRotated: !d.isRotated })));
  };

  const refreshAll = () => {
    // Force refresh by appending a timestamp or just re-setting the URL
    const currentUrl = url;
    setUrl('');
    setTimeout(() => setUrl(currentUrl), 50);
  };

  const handleBulkScreenshotDownload = async () => {
    setIsCapturing(true);
    const zip = new JSZip();
    const domain = url.replace('https://', '').replace('http://', '').split('/')[0].replace(/\./g, '-');
    const date = new Date().toISOString().split('T')[0].replace(/-/g, '');

    try {
      const capturePromises = selectedDevicesForScreenshot.map(async (deviceId) => {
        const device = devices.find(d => d.id === deviceId);
        if (device) {
          const width = device.isRotated ? device.height : device.width;
          const height = device.isRotated ? device.width : device.height;
          const filename = `screenshot-${device.name.replace(/\s+/g, '-')}-${domain}-${date}.png`;

          const response = await fetch(`/api/screenshot?url=${encodeURIComponent(url)}&width=${width}&height=${height}`);
          if (response.ok) {
            const blob = await response.blob();
            zip.file(filename, blob);
          }
        }
      });

      await Promise.all(capturePromises);

      const content = await zip.generateAsync({ type: 'blob' });
      saveAs(content, `screenshots-${domain}-${date}.zip`);
    } catch (error) {
      console.error("Bulk screenshot error:", error);
      alert("Some screenshots failed to capture.");
    } finally {
      setIsCapturing(false);
      setIsBulkScreenshotModalOpen(false);
      setSelectedDevicesForScreenshot([]);
    }
  };

  const toggleDeviceSelection = (id: string) => {
    setSelectedDevicesForScreenshot(prev => 
      prev.includes(id) ? prev.filter(deviceId => deviceId !== id) : [...prev, id]
    );
  };

  return (
    <div className="flex flex-col h-screen bg-[#F8F9FA] text-[#1A1A1A] font-sans overflow-hidden">
      {/* Top Navigation Bar */}
      <header className="h-16 bg-white border-b border-[#E5E7EB] flex items-center px-6 justify-between z-50 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="flex flex-col items-start leading-none">
              <div className="flex items-center gap-1.5">
                <div className="w-6 h-6 bg-[#6366F1] rounded flex items-center justify-center text-white">
                  <Maximize2 size={14} strokeWidth={3} />
                </div>
                <span className="font-black text-xl tracking-tighter text-[#1A1A1A]">WPBrigade</span>
              </div>
              <span className="text-[9px] font-bold text-gray-400 uppercase tracking-[0.2em] mt-0.5 ml-7">Software Development</span>
            </div>
          </div>

          <form onSubmit={handleUrlSubmit} className="flex items-center ml-8">
            <div className="relative group">
              <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-gray-400">
                <Search size={16} />
              </div>
              <input
                type="text"
                value={inputUrl}
                onChange={(e) => setInputUrl(e.target.value)}
                className="w-[400px] h-10 pl-10 pr-12 bg-[#F3F4F6] border-none rounded-full text-sm focus:ring-2 focus:ring-[#6366F1] transition-all outline-none"
                placeholder="Enter website URL..."
              />
              <button 
                type="submit"
                className="absolute right-1 top-1 bottom-1 px-3 bg-white rounded-full shadow-sm hover:bg-gray-50 transition-colors text-[#6366F1]"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </form>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center bg-[#F3F4F6] rounded-full p-1 mr-4">
            <button 
              onClick={() => setZoom(Math.max(20, zoom - 10))}
              className="p-1.5 hover:bg-white rounded-full transition-all text-gray-500 hover:text-[#6366F1]"
            >
              <Minus size={16} />
            </button>
            <span className="px-3 text-xs font-semibold text-gray-600 min-w-[50px] text-center">
              {zoom}%
            </span>
            <button 
              onClick={() => setZoom(Math.min(100, zoom + 10))}
              className="p-1.5 hover:bg-white rounded-full transition-all text-gray-500 hover:text-[#6366F1]"
            >
              <Plus size={16} />
            </button>
          </div>

          <div className="flex items-center gap-1 border-r border-gray-200 pr-4 mr-4">
            <ToolbarButton 
              icon={<Camera size={18} />} 
              tooltip="Bulk Screenshot" 
              onClick={() => {
                setSelectedDevicesForScreenshot(devices.map(d => d.id));
                setIsBulkScreenshotModalOpen(true);
              }}
            />
            <ToolbarButton 
              icon={<RotateCw size={18} />} 
              tooltip="Rotate All" 
              onClick={rotateAll}
            />
            <ToolbarButton icon={<Wand2 size={18} />} tooltip="AI Analysis" />
            <ToolbarButton 
              icon={<RefreshCw size={18} />} 
              tooltip="Refresh All" 
              onClick={refreshAll}
            />
            {user && (
              <ToolbarButton 
                icon={isSaving ? <RefreshCw size={18} className="animate-spin" /> : <Save size={18} />} 
                tooltip={lastSaved ? `Last saved: ${lastSaved.toLocaleTimeString()}` : "Save to Cloud"} 
                onClick={() => saveToCloud(devices)}
              />
            )}
          </div>

          <div className="flex items-center gap-2 border-r border-gray-200 pr-4 mr-4">
            {isAuthReady && (
              user ? (
                <div className="flex items-center gap-3">
                  <div className="flex flex-col items-end">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Logged in as</span>
                    <span className="text-xs font-bold text-gray-700">{user.displayName || user.email}</span>
                  </div>
                  <button 
                    onClick={handleLogout}
                    className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-full transition-all"
                    title="Logout"
                  >
                    <LogOut size={18} />
                  </button>
                </div>
              ) : (
                <button 
                  onClick={handleLogin}
                  className="flex items-center gap-2 bg-white border border-gray-200 text-gray-700 px-4 py-2 rounded-full text-sm font-semibold hover:bg-gray-50 transition-all shadow-sm"
                >
                  <LogIn size={18} />
                  Login to Save
                </button>
              )
            )}
          </div>

          <button 
            onClick={() => setIsAddingDevice(true)}
            className="flex items-center gap-2 bg-[#6366F1] text-white px-4 py-2 rounded-full text-sm font-semibold hover:bg-[#4F46E5] transition-all shadow-md shadow-indigo-100"
          >
            <Plus size={18} />
            Add Device
          </button>
          
          <button className="ml-2 text-gray-400 hover:text-red-500 transition-colors">
            <X size={20} />
          </button>
        </div>
      </header>

      {/* Main Preview Area */}
      <main className="flex-1 overflow-auto bg-[#F0F2F5] relative">
        {/* Grid Background */}
        <div 
          className="absolute inset-0 pointer-events-none opacity-[0.03]" 
          style={{ 
            backgroundImage: 'radial-gradient(#000 1px, transparent 1px)', 
            backgroundSize: '24px 24px' 
          }} 
        />

        <div 
          className="p-12 flex gap-12 items-start min-w-max transition-transform duration-300 ease-out origin-top-left"
          style={{ transform: `scale(${zoom / 100})` }}
        >
          <AnimatePresence mode="popLayout">
            {devices.map((device) => (
              <DeviceFrame 
                key={device.id} 
                device={device} 
                url={url} 
                onRotate={() => toggleRotate(device.id)}
                onRemove={() => removeDevice(device.id)}
                onScreenshot={() => handleScreenshotClick(device.name)}
              />
            ))}
          </AnimatePresence>
        </div>
      </main>

      {/* Add Device Modal */}
      <AnimatePresence>
        {isAddingDevice && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAddingDevice(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="relative bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden"
            >
              <div className="p-6 border-b border-gray-100 flex justify-between items-center">
                <h3 className="text-xl font-bold">Add New Device</h3>
                <button onClick={() => setIsAddingDevice(false)} className="text-gray-400 hover:text-gray-600">
                  <X size={20} />
                </button>
              </div>
              
              <div className="max-h-[70vh] overflow-y-auto">
                <div className="p-6">
                  <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4">Presets</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <PresetDeviceButton 
                      name="iPhone 13" 
                      width={390} 
                      height={844} 
                      type="mobile" 
                      onClick={() => addDevice({ name: 'iPhone 13', width: 390, height: 844, type: 'mobile' })} 
                    />
                    <PresetDeviceButton 
                      name="Pixel 6" 
                      width={412} 
                      height={915} 
                      type="mobile" 
                      onClick={() => addDevice({ name: 'Pixel 6', width: 412, height: 915, type: 'mobile' })} 
                    />
                    <PresetDeviceButton 
                      name="iPad Pro" 
                      width={1024} 
                      height={1366} 
                      type="tablet" 
                      onClick={() => addDevice({ name: 'iPad Pro', width: 1024, height: 1366, type: 'tablet' })} 
                    />
                    <PresetDeviceButton 
                      name="Desktop HD" 
                      width={1920} 
                      height={1080} 
                      type="desktop" 
                      onClick={() => addDevice({ name: 'Desktop HD', width: 1920, height: 1080, type: 'desktop' })} 
                    />
                  </div>
                </div>

                <div className="p-6 bg-gray-50 border-t border-gray-100">
                  <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4">Custom Device</h4>
                  <form onSubmit={handleCustomDeviceSubmit} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-gray-500 mb-1">Device Name</label>
                      <input
                        type="text"
                        required
                        value={customDevice.name}
                        onChange={(e) => setCustomDevice({ ...customDevice, name: e.target.value })}
                        placeholder="e.g. My Custom Tablet"
                        className="w-full px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-[#6366F1] outline-none transition-all"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-gray-500 mb-1">Width (px)</label>
                        <input
                          type="number"
                          required
                          value={customDevice.width}
                          onChange={(e) => setCustomDevice({ ...customDevice, width: e.target.value })}
                          placeholder="375"
                          className="w-full px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-[#6366F1] outline-none transition-all"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-500 mb-1">Height (px)</label>
                        <input
                          type="number"
                          required
                          value={customDevice.height}
                          onChange={(e) => setCustomDevice({ ...customDevice, height: e.target.value })}
                          placeholder="667"
                          className="w-full px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-[#6366F1] outline-none transition-all"
                        />
                      </div>
                    </div>
                    <button 
                      type="submit"
                      className="w-full bg-[#6366F1] text-white py-3 rounded-xl text-sm font-bold hover:bg-[#4F46E5] transition-all shadow-lg shadow-indigo-100 mt-2"
                    >
                      Add Custom Device
                    </button>
                  </form>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Screenshot Prompt Modal */}
      <AnimatePresence>
        {screenshotPrompt && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setScreenshotPrompt(null)}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="relative bg-white rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden"
            >
              <div className="p-6 border-b border-gray-100 flex justify-between items-center">
                <h3 className="text-lg font-bold">Save Screenshot</h3>
                <button onClick={() => setScreenshotPrompt(null)} className="text-gray-400 hover:text-gray-600">
                  <X size={20} />
                </button>
              </div>
              <form 
                onSubmit={(e) => {
                  e.preventDefault();
                  const formData = new FormData(e.currentTarget);
                  confirmScreenshot(formData.get('filename') as string);
                }}
                className="p-6 space-y-4"
              >
                <div className="flex items-center gap-3 p-3 bg-indigo-50 rounded-xl border border-indigo-100">
                  <Camera className={`text-[#6366F1] ${isCapturing ? 'animate-pulse' : ''}`} size={20} />
                  <div className="text-xs font-medium text-indigo-700">
                    {isCapturing ? 'Processing real capture...' : `Ready to capture ${screenshotPrompt.deviceName} view`}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1">Filename</label>
                  <input
                    type="text"
                    name="filename"
                    required
                    defaultValue={screenshotPrompt.defaultFilename}
                    className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-[#6366F1] outline-none transition-all"
                  />
                </div>
                <div className="flex gap-3 pt-2">
                  <button 
                    type="button"
                    onClick={() => setScreenshotPrompt(null)}
                    className="flex-1 px-4 py-2 border border-gray-200 rounded-xl text-sm font-bold text-gray-500 hover:bg-gray-50 transition-all"
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit"
                    disabled={isCapturing}
                    className="flex-1 bg-[#6366F1] text-white py-2 rounded-xl text-sm font-bold hover:bg-[#4F46E5] transition-all shadow-lg shadow-indigo-100 disabled:opacity-50"
                  >
                    {isCapturing ? 'Capturing...' : 'Download'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Bulk Screenshot Modal */}
      <AnimatePresence>
        {isBulkScreenshotModalOpen && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsBulkScreenshotModalOpen(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="relative bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden"
            >
              <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-white sticky top-0 z-10">
                <div>
                  <h3 className="text-xl font-bold">Bulk Screenshot</h3>
                  <p className="text-xs text-gray-500 mt-1">Select devices to capture and download as ZIP</p>
                </div>
                <button onClick={() => setIsBulkScreenshotModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                  <X size={20} />
                </button>
              </div>
              
              <div className="p-6 max-h-[60vh] overflow-y-auto">
                <div className="space-y-3">
                  {devices.map((device) => (
                    <div 
                      key={device.id}
                      onClick={() => toggleDeviceSelection(device.id)}
                      className={`flex items-center justify-between p-4 rounded-2xl border cursor-pointer transition-all ${
                        selectedDevicesForScreenshot.includes(device.id)
                          ? 'border-[#6366F1] bg-[#6366F1]/5'
                          : 'border-gray-100 hover:border-gray-200'
                      }`}
                    >
                      <div className="flex items-center gap-4">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                          selectedDevicesForScreenshot.includes(device.id)
                            ? 'bg-[#6366F1] text-white'
                            : 'bg-gray-50 text-gray-400'
                        }`}>
                          {device.type === 'mobile' ? <Smartphone size={20} /> : device.type === 'tablet' ? <Tablet size={20} /> : <Monitor size={20} />}
                        </div>
                        <div>
                          <div className="text-sm font-bold text-gray-800">{device.name}</div>
                          <div className="text-[10px] text-gray-400 uppercase tracking-wider">
                            {device.width} × {device.height}
                          </div>
                        </div>
                      </div>
                      <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${
                        selectedDevicesForScreenshot.includes(device.id)
                          ? 'bg-[#6366F1] border-[#6366F1] text-white'
                          : 'border-gray-200'
                      }`}>
                        {selectedDevicesForScreenshot.includes(device.id) && <Check size={14} strokeWidth={3} />}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-6 bg-gray-50 border-t border-gray-100 flex gap-3">
                <button 
                  onClick={() => setIsBulkScreenshotModalOpen(false)}
                  className="flex-1 px-4 py-3 border border-gray-200 rounded-xl text-sm font-bold text-gray-500 hover:bg-gray-50 transition-all"
                >
                  Cancel
                </button>
                <button 
                  disabled={selectedDevicesForScreenshot.length === 0 || isCapturing}
                  onClick={handleBulkScreenshotDownload}
                  className="flex-2 bg-[#6366F1] text-white px-6 py-3 rounded-xl text-sm font-bold hover:bg-[#4F46E5] transition-all shadow-lg shadow-indigo-100 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isCapturing ? (
                    <RefreshCw size={18} className="animate-spin" />
                  ) : (
                    <Download size={18} />
                  )}
                  {isCapturing ? 'Processing...' : `Download ZIP (${selectedDevicesForScreenshot.length})`}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Chat Mock */}
      <div className="fixed bottom-6 right-6 z-50">
        <button className="w-14 h-14 bg-[#6366F1] rounded-full flex items-center justify-center text-white shadow-lg hover:scale-110 transition-transform">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3 21 1.9-5.7a8.5 8.5 0 1 1 3.8 3.8z"/></svg>
        </button>
      </div>
    </div>
  );
}

function ToolbarButton({ icon, tooltip, onClick }: { icon: React.ReactNode, tooltip: string, onClick?: () => void }) {
  return (
    <button 
      onClick={onClick}
      className="p-2 text-gray-500 hover:text-[#6366F1] hover:bg-gray-100 rounded-lg transition-all relative group"
    >
      {icon}
      <span className="absolute -bottom-10 left-1/2 -translate-x-1/2 bg-gray-800 text-white text-[10px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">
        {tooltip}
      </span>
    </button>
  );
}

interface DeviceFrameProps {
  key?: string | number;
  device: Device;
  url: string;
  onRotate: () => void;
  onRemove: () => void;
  onScreenshot: () => void;
}

function DeviceFrame({ 
  device, 
  url, 
  onRotate, 
  onRemove,
  onScreenshot
}: DeviceFrameProps) {
  const width = device.isRotated ? device.height : device.width;
  const height = device.isRotated ? device.width : device.height;

  return (
    <motion.div 
      layout
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      className="flex flex-col gap-4"
    >
      <div className="flex items-center justify-between px-2">
        <div className="flex flex-col">
          <span className="text-sm font-bold text-gray-800">{device.name}</span>
          <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wider">
            {width} × {height} • {device.isRotated ? 'Landscape' : 'Portrait'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button 
            onClick={onRotate}
            className="p-1.5 text-gray-400 hover:text-[#6366F1] hover:bg-white rounded-md transition-all shadow-sm"
          >
            <RotateCw size={14} />
          </button>
          <button 
            onClick={onScreenshot}
            className="p-1.5 text-gray-400 hover:text-[#6366F1] hover:bg-white rounded-md transition-all shadow-sm"
          >
            <Camera size={14} />
          </button>
          <button 
            onClick={onRemove}
            className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-white rounded-md transition-all shadow-sm"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div 
        className="bg-white rounded-[2rem] p-3 shadow-2xl border border-gray-200 relative group"
        style={{ width: width + 24, height: height + 24 }}
      >
        {/* Device Bezel Details */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-24 h-6 bg-white rounded-b-2xl z-10 flex items-center justify-center gap-2">
          <div className="w-8 h-1 bg-gray-100 rounded-full" />
          <div className="w-2 h-2 bg-gray-100 rounded-full" />
        </div>

        <div className="w-full h-full rounded-[1.5rem] overflow-hidden bg-gray-50 border border-gray-100 relative">
          <iframe 
            src={url} 
            className="w-full h-full border-none"
            title={device.name}
            sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
          />
          
          {/* Overlay for interaction feedback */}
          <div className="absolute inset-0 pointer-events-none border-4 border-transparent group-hover:border-[#6366F1]/10 transition-colors rounded-[1.5rem]" />
        </div>

        <div className="absolute top-4 right-6 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
          <a 
            href={url} 
            target="_blank" 
            rel="noopener noreferrer"
            className="p-2 bg-white/90 backdrop-blur shadow-lg rounded-full text-[#6366F1] hover:scale-110 transition-transform"
          >
            <ExternalLink size={14} />
          </a>
        </div>
      </div>
      
      <div className="flex justify-center">
        <button className="text-[11px] font-semibold text-[#6366F1] hover:underline flex items-center gap-1">
          Test on Real Device <ChevronRight size={12} />
        </button>
      </div>
    </motion.div>
  );
}

function PresetDeviceButton({ name, width, height, type, onClick }: { 
  name: string; 
  width: number; 
  height: number; 
  type: 'mobile' | 'tablet' | 'desktop';
  onClick: () => void;
}) {
  const Icon = type === 'mobile' ? Smartphone : type === 'tablet' ? Tablet : Monitor;
  
  return (
    <button 
      onClick={onClick}
      className="flex flex-col items-center gap-3 p-4 border border-gray-100 rounded-2xl hover:border-[#6366F1] hover:bg-[#6366F1]/5 transition-all group"
    >
      <div className="w-12 h-12 rounded-xl bg-gray-50 flex items-center justify-center text-gray-400 group-hover:text-[#6366F1] group-hover:bg-white transition-all">
        <Icon size={24} />
      </div>
      <div className="text-center">
        <div className="text-sm font-bold text-gray-800">{name}</div>
        <div className="text-[10px] text-gray-400">{width} × {height}</div>
      </div>
    </button>
  );
}
