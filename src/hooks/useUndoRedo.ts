import { useState, useCallback, useRef } from 'react';

export interface UseUndoRedoOptions {
  maxHistory?: number;
}

export interface UseUndoRedoResult<T> {
  state: T;
  stateRef: React.MutableRefObject<T>; // Exposed for immediate access in event handlers
  setState: (newState: T) => void; // Direct update (no history)
  setStateWithHistory: (newState: T) => void; // Update and push to history
  startTransaction: () => void; // Mark start of a continuous operation (drag)
  commitTransaction: () => void; // Mark end of a continuous operation
  cancelTransaction: () => void; // Revert to transaction start
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  switchDocument: (state: T, previous: string | null, next: string | null, raw?: string, previousRaw?: string) => void;
  isTransactionActive: () => boolean;
  hasPendingChanges: boolean;
}

export function useUndoRedo<T>(initialState: T, options: UseUndoRedoOptions = {}): UseUndoRedoResult<T> {
  const { maxHistory = 100 } = options;

  const [state, _setState] = useState<T>(initialState);
  const stateRef = useRef<T>(initialState);
  
  const undoStack = useRef<T[]>([]);
  const redoStack = useRef<T[]>([]);
  
  // Use state for depths to trigger re-renders of UI controls
  const [undoDepth, setUndoDepth] = useState(0);
  const [redoDepth, setRedoDepth] = useState(0);

  const updateDepths = useCallback(() => {
    setUndoDepth(undoStack.current.length);
    setRedoDepth(redoStack.current.length);
  }, []);

  const setState = useCallback((newState: T) => {
    stateRef.current = newState;
    _setState(newState);
  }, []);

  const setStateWithHistory = useCallback((newState: T) => {
    // Check strict equality to prevent useless history
    if (newState === stateRef.current) return;

    undoStack.current.push(stateRef.current);
    if (undoStack.current.length > maxHistory) {
      undoStack.current.shift();
    }
    
    // Clear redo stack on new change
    redoStack.current = [];
    
    stateRef.current = newState;
    _setState(newState);
    
    updateDepths();
  }, [maxHistory, updateDepths]);

  const transactionStartRef = useRef<T | null>(null);

  const startTransaction = useCallback(() => {
    // Only set if not already in transaction to support nested calls if any (though flat is better)
    if (transactionStartRef.current === null) {
      transactionStartRef.current = stateRef.current;
    }
  }, []);

  const commitTransaction = useCallback(() => {
    if (transactionStartRef.current !== null) {
      // If state changed since transaction start, push the START state to undo stack
      if (transactionStartRef.current !== stateRef.current) {
        undoStack.current.push(transactionStartRef.current);
        if (undoStack.current.length > maxHistory) {
          undoStack.current.shift();
        }
        redoStack.current = [];
        updateDepths();
      }
      transactionStartRef.current = null;
    }
  }, [maxHistory, updateDepths]);

  const cancelTransaction = useCallback(() => {
    if (transactionStartRef.current !== null) {
      const prevState = transactionStartRef.current;
      stateRef.current = prevState;
      _setState(prevState);
      transactionStartRef.current = null;
    }
  }, []);

  const undo = useCallback(() => {
    transactionStartRef.current = null;

    const prev = undoStack.current.pop();
    if (prev === undefined) return;

    // Push current state to redo
    redoStack.current.push(stateRef.current);
    if (redoStack.current.length > maxHistory) {
      redoStack.current.shift();
    }

    stateRef.current = prev;
    _setState(prev);
    
    updateDepths();
  }, [maxHistory, updateDepths]);

  const redo = useCallback(() => {
    transactionStartRef.current = null;

    const next = redoStack.current.pop();
    if (next === undefined) return;

    // Push current state to undo
    undoStack.current.push(stateRef.current);
    if (undoStack.current.length > maxHistory) {
      undoStack.current.shift();
    }

    stateRef.current = next;
    _setState(next);
    
    updateDepths();
  }, [maxHistory, updateDepths]);

  const cache = useRef(new Map<string, { raw?: string; undo: T[]; redo: T[] }>());
  const switchDocument = useCallback((state: T, previous: string | null, next: string | null, raw?: string, previousRaw?: string) => {
    const histories = cache.current;
    if (previous) {
      histories.set(previous, { raw: previousRaw, undo: undoStack.current, redo: redoStack.current });
      if (histories.size > 8) histories.delete(histories.keys().next().value!);
    }
    const old = next ? histories.get(next) : undefined;
    if (next) histories.delete(next);
    const match = old && raw === old.raw;
    undoStack.current = match && old ? old.undo : [];
    redoStack.current = match && old ? old.redo : [];
    stateRef.current = state;
    _setState(state);
    transactionStartRef.current = null;
    updateDepths();
  }, [updateDepths]);

  const isTransactionActive = useCallback(() => {
    return transactionStartRef.current !== null;
  }, []);

  return {
    state,
    stateRef,
    setState,
    setStateWithHistory,
    startTransaction,
    commitTransaction,
    cancelTransaction,
    undo,
    redo,
    hasPendingChanges: transactionStartRef.current !== null && transactionStartRef.current !== state,
    canUndo: undoDepth > 0 || (transactionStartRef.current !== null && transactionStartRef.current !== state),
    canRedo: redoDepth > 0,
    switchDocument,
    isTransactionActive
  };
}
