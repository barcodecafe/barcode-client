import { createContext, useContext, useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { useSettings } from './SettingsContext';

const FulfillmentContext = createContext();

export const FulfillmentProvider = ({ children }) => {
  const { settings } = useSettings();
  const selfPickupEnabled = Boolean(settings?.selfPickupEnabled);

  const [fulfillmentMode, setFulfillmentModeState] = useState(() => {
    try {
      const saved = localStorage.getItem('barcode_fulfillment_mode');
      return saved === 'pickup' ? 'pickup' : 'delivery';
    } catch {
      return 'delivery';
    }
  });

  const [selectedBranch, setSelectedBranchState] = useState(() => {
    try {
      const saved = localStorage.getItem('barcode_selected_branch');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const checkIsAdminOrRider = () => {
    try {
      if (typeof window === 'undefined') return false;
      const path = window.location.pathname || '';
      return path.startsWith('/admin') || path.startsWith('/rider');
    } catch {
      return false;
    }
  };

  const [hasChosenSession, setHasChosenSession] = useState(() => {
    try {
      // Clean up legacy localStorage item if present
      localStorage.removeItem('barcode_fulfillment_chosen');
      return sessionStorage.getItem('barcode_fulfillment_chosen') === 'true';
    } catch {
      return false;
    }
  });

  const [isExplicitlyOpen, setIsExplicitlyOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem('barcode_fulfillment_mode', selfPickupEnabled ? fulfillmentMode : 'delivery');
    } catch (err) {
      console.error('Failed to save fulfillment mode:', err);
    }
  }, [fulfillmentMode, selfPickupEnabled]);

  useEffect(() => {
    try {
      if (selfPickupEnabled && selectedBranch) {
        localStorage.setItem('barcode_selected_branch', JSON.stringify(selectedBranch));
      } else {
        localStorage.removeItem('barcode_selected_branch');
      }
    } catch (err) {
      console.error('Failed to save selected branch:', err);
    }
  }, [selectedBranch, selfPickupEnabled]);

  const markFulfillmentChosen = () => {
    setHasChosenSession(true);
    try {
      sessionStorage.setItem('barcode_fulfillment_chosen', 'true');
    } catch (err) {
      console.error('Failed to mark fulfillment chosen:', err);
    }
  };

  const setFulfillmentMode = (mode) => {
    if (mode !== 'delivery' && mode !== 'pickup') return;
    if (mode === 'pickup' && !selfPickupEnabled) return;
    setFulfillmentModeState(mode);
    if (mode === 'delivery') {
      setSelectedBranchState(null);
    }
    markFulfillmentChosen();
    if (mode === 'pickup' && !selectedBranch && !checkIsAdminOrRider()) {
      setIsExplicitlyOpen(true);
    }
  };

  const setSelectedBranch = (branch) => {
    setSelectedBranchState(selfPickupEnabled ? branch : null);
  };

  const selectPickupBranch = (branch) => {
    if (!branch || !selfPickupEnabled) return;
    setSelectedBranchState(branch);
    setFulfillmentModeState('pickup');
    markFulfillmentChosen();
    setIsExplicitlyOpen(false);
    toast.success(`Selected ${branch.name || 'Branch Outlet'} for Self-Pickup!`, {
      icon: '🛍️',
      position: 'top-center',
    });
  };

  const selectHomeDelivery = () => {
    setFulfillmentModeState('delivery');
    setSelectedBranchState(null);
    markFulfillmentChosen();
    setIsExplicitlyOpen(false);
    toast.success('Switched to Home Delivery mode!', {
      icon: '🚚',
      position: 'top-center',
    });
  };

  const openFulfillmentModal = () => {
    if (!selfPickupEnabled || checkIsAdminOrRider()) return;
    setIsExplicitlyOpen(true);
  };

  const closeFulfillmentModal = () => {
    markFulfillmentChosen();
    setIsExplicitlyOpen(false);
  };

  const ensureFulfillmentSelected = () => {
    if (!selfPickupEnabled || checkIsAdminOrRider()) return true;
    try {
      const hasChosen = sessionStorage.getItem('barcode_fulfillment_chosen');
      const savedMode = localStorage.getItem('barcode_fulfillment_mode');
      const savedBranch = localStorage.getItem('barcode_selected_branch');

      if (!hasChosen || (savedMode === 'pickup' && !savedBranch)) {
        setIsExplicitlyOpen(true);
        toast('Please confirm Home Delivery or Pickup Branch first!', {
          icon: '📍',
          position: 'top-center',
        });
        return false;
      }
      return true;
    } catch {
      return true;
    }
  };

  const effectiveMode = selfPickupEnabled ? fulfillmentMode : 'delivery';
  const effectiveBranch = selfPickupEnabled ? selectedBranch : null;
  const isFulfillmentModalOpen =
    selfPickupEnabled && !checkIsAdminOrRider() && (isExplicitlyOpen || !hasChosenSession);

  return (
    <FulfillmentContext.Provider
      value={{
        fulfillmentMode: effectiveMode,
        selectedBranch: effectiveBranch,
        selfPickupEnabled,
        isFulfillmentModalOpen,
        setFulfillmentMode,
        setSelectedBranch,
        selectPickupBranch,
        selectHomeDelivery,
        openFulfillmentModal,
        closeFulfillmentModal,
        ensureFulfillmentSelected,
        isPickup: effectiveMode === 'pickup',
      }}
    >
      {children}
    </FulfillmentContext.Provider>
  );
};

export const useFulfillment = () => {
  const context = useContext(FulfillmentContext);
  if (!context) {
    throw new Error('useFulfillment must be used within a FulfillmentProvider');
  }
  return context;
};
