/**
 * Main application component
 * Manages flowchart state and coordinates all interactions
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { Flowchart, Node, Edge, Position } from './models/types';
import {
  createFlowchart,
  createNode,
  addNode,
  updateNode,
  removeNode,
  createEdge,
  addEdge,
  removeEdge,
  applyDerivedFlowchart,
} from './models/flowchart';
import { Canvas } from './components/Canvas';
import { Toolbar } from './components/Toolbar';
import { PropertyPanel } from './components/PropertyPanel';
import { FileExplorer } from './components/FileExplorer';
import { useUndoRedo } from './hooks/useUndoRedo';
import { getNodeDisplayText } from './models/nodeTag';

import { usePlotFiles } from './hooks/usePlotFiles';

function App() {
  const [initial] = useState(() => createFlowchart());
  const history = useUndoRedo<Flowchart>(initial);
  const {
    state: flowchart,
    stateRef: flowchartRef,
    setState: setFlowchart,
    setStateWithHistory,
    startTransaction,
    commitTransaction,
    undo,
    redo,
    canUndo,
    canRedo,
    isTransactionActive
  } = history;

  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(new Set());
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectingFrom, setConnectingFrom] = useState<{
    nodeId: string;
    pointId: string;
  } | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const nodeIdCounter = useRef(0);
  const canvasViewStateRef = useRef<{ x: number; y: number; scale: number } | null>(null);
  const lastMouseCanvasPosRef = useRef<Position | null>(null);
  const clipboardRef = useRef<{ nodes: Node[]; edges: Edge[]; bboxCenter: Position } | null>(null);

  // Selection management functions
  const selectNodes = useCallback((ids: string[] | Set<string>) => {
    setSelectedNodeIds(new Set(ids));
    setSelectedEdgeId(null);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedNodeIds(new Set());
    setSelectedEdgeId(null);
  }, []);


  // Undo/Redo Handlers
  const handleUndo = useCallback(() => {
    undo();
    setSelectedNodeIds(new Set());
    setSelectedEdgeId(null);
    setConnectingFrom(null);
  }, [undo]);

  const handleRedo = useCallback(() => {
    redo();
    setSelectedNodeIds(new Set());
    setSelectedEdgeId(null);
    setConnectingFrom(null);
  }, [redo]);

  const isUndoableEdgeUpdate = (updates: Partial<Edge>): boolean => {
    return 'color' in updates;
  };

  // Node operations
  const handleAddNode = useCallback(() => {
    // Calculate center of visible canvas area
    let centerX = 400;
    let centerY = 300;
    
    if (canvasViewStateRef.current && canvasRef.current) {
      const viewState = canvasViewStateRef.current;
      const rect = canvasRef.current.getBoundingClientRect();
      
      const visibleCenterX = (rect.width / 2 - viewState.x) / viewState.scale;
      const visibleCenterY = (rect.height / 2 - viewState.y) / viewState.scale;
      
      centerX = visibleCenterX;
      centerY = visibleCenterY;
    }
    
    const newNode = createNode(
      `node-${nodeIdCounter.current++}`,
      { x: centerX, y: centerY },
      { width: 150, height: 80 }
    );
    setStateWithHistory(applyDerivedFlowchart(addNode(flowchartRef.current, newNode)));
  }, [flowchartRef, setStateWithHistory]);

  const handleNodeMove = useCallback((nodeId: string, position: Position) => {
    // During move (drag), we update state directly without history history is handled by transaction
    const currentNode = flowchartRef.current.nodes.find((n) => n.id === nodeId);
    if (!currentNode) return;

    // If this node is in the selection and there are multiple selected nodes, move all of them
    if (selectedNodeIds.has(nodeId) && selectedNodeIds.size > 1) {
      const oldPos = currentNode.position;
      const delta = {
        x: position.x - oldPos.x,
        y: position.y - oldPos.y,
      };

      // Update all selected nodes with the same delta
      let updatedFlowchart = flowchartRef.current;
      selectedNodeIds.forEach((id) => {
        const node = updatedFlowchart.nodes.find((n) => n.id === id);
        if (node) {
          updatedFlowchart = updateNode(updatedFlowchart, id, {
            position: {
              x: node.position.x + delta.x,
              y: node.position.y + delta.y,
            },
          });
        }
      });
      setFlowchart(updatedFlowchart);
    } else {
      // Single node move
      setFlowchart(updateNode(flowchartRef.current, nodeId, { position }));
    }
  }, [flowchartRef, setFlowchart, selectedNodeIds]);

  const handleNodeUpdate = useCallback((nodeId: string, updates: Partial<Node>) => {
    // Root node is read-only except position/size/connectionPoints (allow move/resize).
    const currentNode = flowchartRef.current.nodes.find((n) => n.id === nodeId);
    if (currentNode?.tag === 'root') {
      const safeUpdates: Partial<Node> = {};
      if (updates.position) safeUpdates.position = updates.position;
      if (updates.size) safeUpdates.size = updates.size;
      if (updates.connectionPoints) safeUpdates.connectionPoints = updates.connectionPoints;
      // Ignore any other changes (tag/text/actor/backgroundColor/etc.)
      updates = safeUpdates;
    }

    const changed = updateNode(flowchartRef.current, nodeId, updates);
    if (isTransactionActive() && !updates.tag) setFlowchart(changed);
    else setStateWithHistory(applyDerivedFlowchart(changed));
  }, [flowchartRef, isTransactionActive, setFlowchart, setStateWithHistory]);

  const handleNodeSelect = useCallback((nodeId: string | null) => {
    if (nodeId === null) {
      clearSelection();
      return;
    }

    // If the clicked node is already selected, keep the current multi-selection.
    // This is required so that dragging one of the selected nodes moves the whole group.
    if (selectedNodeIds.has(nodeId)) {
      setSelectedEdgeId(null);
      return;
    }

    // Otherwise, single click replaces selection with this node
    setSelectedNodeIds(new Set([nodeId]));
    setSelectedEdgeId(null);
  }, [clearSelection, selectedNodeIds]);

  // Edge operations
  const handleConnectionStart = useCallback((nodeId: string, pointId: string) => {
    setConnectingFrom({ nodeId, pointId });
  }, []);

  const handleConnectionEnd = useCallback(
    (nodeId: string, pointId: string) => {
      if (!connectingFrom || connectingFrom.nodeId === nodeId) {
        setConnectingFrom(null);
        return;
      }

      // Check for duplicate edge
      const fc = flowchartRef.current;
      const duplicate = fc.edges.some(
        (e) =>
          e.sourceNodeId === connectingFrom.nodeId &&
          e.sourcePointId === connectingFrom.pointId &&
          e.targetNodeId === nodeId &&
          e.targetPointId === pointId
      );

      if (duplicate) {
        console.warn('连接已存在，跳过创建');
        setConnectingFrom(null);
        return;
      }

      const sourceExists = fc.nodes.some((n) => n.id === connectingFrom.nodeId);
      const targetExists = fc.nodes.some((n) => n.id === nodeId);

      if (!sourceExists || !targetExists) {
        console.error('源节点或目标节点不存在');
        setConnectingFrom(null);
        return;
      }

      try {
        const newEdge = createEdge(
          `edge-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          connectingFrom.nodeId,
          connectingFrom.pointId,
          nodeId,
          pointId
        );
        setStateWithHistory(applyDerivedFlowchart(addEdge(fc, newEdge)));
      } catch (error) {
        console.error('创建连接失败:', error);
      }

      setConnectingFrom(null);
    },
    [connectingFrom, flowchartRef, setStateWithHistory]
  );

  const handleConnectionCancel = useCallback(() => {
    setConnectingFrom(null);
  }, []);

  const handleEdgeSelect = useCallback((edgeId: string | null) => {
    setSelectedEdgeId(edgeId);
    setSelectedNodeIds(new Set());
  }, []);

  const handleEdgeDelete = useCallback((edgeId: string) => {
    setStateWithHistory(applyDerivedFlowchart(removeEdge(flowchartRef.current, edgeId)));
    setSelectedEdgeId(null);
  }, [flowchartRef, setStateWithHistory]);

  const handleEdgeUpdate = useCallback((edgeId: string, updates: Partial<Edge>) => {
    const undoable = isUndoableEdgeUpdate(updates);
    
    if (!undoable) {
       setFlowchart({
        ...flowchartRef.current,
        edges: flowchartRef.current.edges.map((edge) => (edge.id === edgeId ? { ...edge, ...updates } : edge)),
      });
      return;
    }

    if (isTransactionActive()) {
        setFlowchart({
            ...flowchartRef.current,
            edges: flowchartRef.current.edges.map((edge) => (edge.id === edgeId ? { ...edge, ...updates } : edge)),
        });
    } else {
        setStateWithHistory({
            ...flowchartRef.current,
            edges: flowchartRef.current.edges.map((edge) => (edge.id === edgeId ? { ...edge, ...updates } : edge)),
        });
    }
  }, [flowchartRef, isUndoableEdgeUpdate, setFlowchart, setStateWithHistory, isTransactionActive]);

  const handleNodeDelete = useCallback((nodeId: string) => {
    const n = flowchartRef.current.nodes.find((x) => x.id === nodeId);
    if (n?.tag === 'root') return;
    setStateWithHistory(applyDerivedFlowchart(removeNode(flowchartRef.current, nodeId)));
    const newSelection = new Set(selectedNodeIds);
    newSelection.delete(nodeId);
    setSelectedNodeIds(newSelection);
  }, [flowchartRef, setStateWithHistory, selectedNodeIds]);

  const files = usePlotFiles(history, canvasViewStateRef, chart => {
    clearSelection();
    setConnectingFrom(null);
    nodeIdCounter.current = Math.max(0, ...chart.nodes.map(n => Number(n.id.match(/^node-(\d+)$/)?.[1] ?? 0))) + 1;
  });
  const currentFilePath = files.path;
  const handleSave = (as = false) => files.save(as ? 'as' : 'save');

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || document.querySelector('dialog[open]')) return;
      const active = document.activeElement as HTMLElement | null;
      const isEditingText =
        !!active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          (active as HTMLElement).isContentEditable);

      const isCtrlOrCmd = e.ctrlKey || e.metaKey;

      if (isCtrlOrCmd && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        void handleSave(e.shiftKey);
        return;
      }

      if (isCtrlOrCmd && e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
        if (isEditingText) return;
        e.preventDefault();
        handleRedo();
        return;
      }

      if (isCtrlOrCmd && (e.key === 'z' || e.key === 'Z')) {
        if (isEditingText) return;
        e.preventDefault();
        handleUndo();
        return;
      }

      // Copy (Ctrl/Cmd+C)
      if (isCtrlOrCmd && (e.key === 'c' || e.key === 'C')) {
        if (isEditingText) return;
        if (selectedNodeIds.size > 0) {
          e.preventDefault();
          const nodesToCopy = flowchartRef.current.nodes
            .filter((n) => selectedNodeIds.has(n.id) && n.tag !== 'root')
            .map((n) => ({ ...n })); // Deep copy
          
          const edgesToCopy = flowchartRef.current.edges.filter((edge) => {
            return selectedNodeIds.has(edge.sourceNodeId) && selectedNodeIds.has(edge.targetNodeId);
          }).map((e) => ({ ...e })); // Deep copy

          // Calculate bounding box center
          if (nodesToCopy.length > 0) {
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            nodesToCopy.forEach((node) => {
              const left = node.position.x - node.size.width / 2;
              const top = node.position.y - node.size.height / 2;
              const right = node.position.x + node.size.width / 2;
              const bottom = node.position.y + node.size.height / 2;
              minX = Math.min(minX, left);
              minY = Math.min(minY, top);
              maxX = Math.max(maxX, right);
              maxY = Math.max(maxY, bottom);
            });
            const bboxCenter: Position = {
              x: (minX + maxX) / 2,
              y: (minY + maxY) / 2,
            };
            clipboardRef.current = { nodes: nodesToCopy, edges: edgesToCopy, bboxCenter };
          }
        }
        return;
      }

      // Paste (Ctrl/Cmd+V)
      if (isCtrlOrCmd && (e.key === 'v' || e.key === 'V')) {
        if (isEditingText) return;
        if (clipboardRef.current && lastMouseCanvasPosRef.current) {
          e.preventDefault();
          const { nodes: nodesToPaste, edges: edgesToPaste, bboxCenter } = clipboardRef.current;
          const pasteCenter = lastMouseCanvasPosRef.current;
          const offset = {
            x: pasteCenter.x - bboxCenter.x,
            y: pasteCenter.y - bboxCenter.y,
          };

          // Create ID mapping
          const idMap = new Map<string, string>();
          nodesToPaste.forEach((node) => {
            const newId = `node-${nodeIdCounter.current++}`;
            idMap.set(node.id, newId);
          });

          const remapPoint = (node: string, point: string) => idMap.get(node)! + (point.startsWith(node + "-") ? point.slice(node.length) : "-" + point);
          // Create new nodes with remapped IDs
          const newNodes: Node[] = nodesToPaste.map((node) => {
            const newId = idMap.get(node.id)!;
            return {
              ...node,
              id: newId, stageId: undefined, choiceId: undefined,
              optionOrder: node.optionOrder?.flatMap(k => idMap.get(k) ?? []),
              position: {
                x: node.position.x + offset.x,
                y: node.position.y + offset.y,
              },
              connectionPoints: node.connectionPoints.map((cp) => {
                const newCpId = remapPoint(node.id, cp.id);
                return { ...cp, id: newCpId };
              }),
            };
          });

          // Create new edges with remapped IDs
          const newEdges: Edge[] = edgesToPaste.map((edge) => {
            const newSourceId = idMap.get(edge.sourceNodeId)!;
            const newTargetId = idMap.get(edge.targetNodeId)!;
            const newSourcePointId = remapPoint(edge.sourceNodeId, edge.sourcePointId);
            const newTargetPointId = remapPoint(edge.targetNodeId, edge.targetPointId);
            return {
              ...edge,
              id: `edge-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
              sourceNodeId: newSourceId,
              targetNodeId: newTargetId,
              sourcePointId: newSourcePointId,
              targetPointId: newTargetPointId,
            };
          });

          // Add nodes and edges to flowchart
          let updatedFlowchart = flowchartRef.current;
          newNodes.forEach((node) => {
            updatedFlowchart = addNode(updatedFlowchart, node);
          });
          newEdges.forEach((edge) => {
            updatedFlowchart = addEdge(updatedFlowchart, edge);
          });
          updatedFlowchart = applyDerivedFlowchart(updatedFlowchart);
          setStateWithHistory(updatedFlowchart);

          // Select the newly pasted nodes
          setSelectedNodeIds(new Set(newNodes.map((n) => n.id)));
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (isEditingText) return;
        if (selectedEdgeId) {
          e.preventDefault();
          handleEdgeDelete(selectedEdgeId);
          return;
        }
        // Handle multi-select delete
        if (selectedNodeIds.size > 0) {
          e.preventDefault();
          const nodesToDelete = Array.from(selectedNodeIds).filter((id) => {
            const n = flowchartRef.current.nodes.find((x) => x.id === id);
            return n && n.tag !== 'root';
          });
          if (nodesToDelete.length > 0) {
            let updatedFlowchart = flowchartRef.current;
            nodesToDelete.forEach((id) => {
              updatedFlowchart = removeNode(updatedFlowchart, id);
            });
            setStateWithHistory(applyDerivedFlowchart(updatedFlowchart));
            clearSelection();
          }
          return;
        }
        // Fallback to single node delete (for backward compatibility)
        if (selectedNodeIds.size === 1) {
          const nodeId = Array.from(selectedNodeIds)[0];
          const n = flowchartRef.current.nodes.find((x) => x.id === nodeId);
          if (n?.tag === 'root') return;
          e.preventDefault();
          handleNodeDelete(nodeId);
        }
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [handleSave, handleUndo, handleRedo, selectedEdgeId, selectedNodeIds, handleEdgeDelete, handleNodeDelete, flowchartRef, setStateWithHistory, applyDerivedFlowchart, removeNode, clearSelection, addNode, addEdge]);

  const handleExportPNG = useCallback(async () => {
    try {
      if (flowchart.nodes.length === 0) {
        alert('没有节点可导出');
        return;
      }

      const padding = 50;
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;

      flowchart.nodes.forEach((node) => {
        minX = Math.min(minX, node.position.x - node.size.width / 2);
        minY = Math.min(minY, node.position.y - node.size.height / 2);
        maxX = Math.max(maxX, node.position.x + node.size.width / 2);
        maxY = Math.max(maxY, node.position.y + node.size.height / 2);
      });

      const width = maxX - minX + padding * 2;
      const height = maxY - minY + padding * 2;
      const offsetX = -minX + padding;
      const offsetY = -minY + padding;

      const canvas = document.createElement('canvas');
      const scale = 2;
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        alert('无法创建画布上下文');
        return;
      }

      ctx.scale(scale, scale);
      ctx.fillStyle = '#f5f5f5';
      ctx.fillRect(0, 0, width, height);

      flowchart.edges.forEach((edge) => {
        const sourceNode = flowchart.nodes.find((n) => n.id === edge.sourceNodeId);
        const targetNode = flowchart.nodes.find((n) => n.id === edge.targetNodeId);
        if (!sourceNode || !targetNode) return;

        const sourcePoint = sourceNode.connectionPoints.find((p) => p.id === edge.sourcePointId);
        const targetPoint = targetNode.connectionPoints.find((p) => p.id === edge.targetPointId);
        if (!sourcePoint || !targetPoint) return;

        const sourceX = sourceNode.position.x + offsetX;
        const sourceY = sourceNode.position.y + (sourcePoint.type === 'input' ? -sourceNode.size.height / 2 : sourceNode.size.height / 2) + offsetY;
        const targetX = targetNode.position.x + offsetX;
        const targetY = targetNode.position.y + (targetPoint.type === 'input' ? -targetNode.size.height / 2 : targetNode.size.height / 2) + offsetY;

        const dx = targetX - sourceX;
        const controlPoint1X = sourceX + dx * 0.5;
        const controlPoint1Y = sourceY;
        const controlPoint2X = targetX - dx * 0.5;
        const controlPoint2Y = targetY;

        ctx.beginPath();
        ctx.moveTo(sourceX, sourceY);
        ctx.bezierCurveTo(controlPoint1X, controlPoint1Y, controlPoint2X, controlPoint2Y, targetX, targetY);
        ctx.strokeStyle = edge.color || '#666';
        ctx.lineWidth = 2;
        ctx.stroke();

        const angle = Math.atan2(targetY - controlPoint2Y, targetX - controlPoint2X);
        const arrowLength = 10;
        const arrowWidth = 6;
        const arrowX = targetX - Math.cos(angle) * arrowLength;
        const arrowY = targetY - Math.sin(angle) * arrowLength;

        ctx.beginPath();
        ctx.moveTo(targetX, targetY);
        ctx.lineTo(arrowX - arrowWidth * Math.sin(angle), arrowY + arrowWidth * Math.cos(angle));
        ctx.lineTo(arrowX + arrowWidth * Math.sin(angle), arrowY - arrowWidth * Math.cos(angle));
        ctx.closePath();
        ctx.fillStyle = edge.color || '#666';
        ctx.fill();
      });

      flowchart.nodes.forEach((node) => {
        const x = node.position.x - node.size.width / 2 + offsetX;
        const y = node.position.y - node.size.height / 2 + offsetY;

        ctx.fillStyle = node.backgroundColor;
        ctx.strokeStyle = '#1976d2';
        ctx.lineWidth = 2;
        const radius = 8;
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.lineTo(x + node.size.width - radius, y);
        ctx.quadraticCurveTo(x + node.size.width, y, x + node.size.width, y + radius);
        ctx.lineTo(x + node.size.width, y + node.size.height - radius);
        ctx.quadraticCurveTo(x + node.size.width, y + node.size.height, x + node.size.width - radius, y + node.size.height);
        ctx.lineTo(x + radius, y + node.size.height);
        ctx.quadraticCurveTo(x, y + node.size.height, x, y + node.size.height - radius);
        ctx.lineTo(x, y + radius);
        ctx.quadraticCurveTo(x, y, x + radius, y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#333';
        ctx.font = '14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const paddingX = 10;
        const maxTextWidth = Math.max(10, node.size.width - paddingX * 2);
        const lineHeight = 18;

        const wrapLine = (text: string): string[] => {
          const trimmed = text.replace(/\r/g, '');
          if (!trimmed) return [''];

          const result: string[] = [];
          let current = '';

          const tokens = trimmed.includes(' ') ? trimmed.split(/(\s+)/) : Array.from(trimmed);

          for (const token of tokens) {
            const test = current + token;
            if (ctx.measureText(test).width <= maxTextWidth) {
              current = test;
              continue;
            }

            if (current.trim().length > 0) {
              result.push(current.trimEnd());
              current = token.trimStart();
              continue;
            }

            let chunk = '';
            for (const ch of Array.from(token)) {
              const t = chunk + ch;
              if (ctx.measureText(t).width <= maxTextWidth) {
                chunk = t;
              } else {
                if (chunk) result.push(chunk);
                chunk = ch;
              }
            }
            current = chunk;
          }

          if (current.length > 0) result.push(current.trimEnd());
          return result.length ? result : [''];
        };

        const manualLines = getNodeDisplayText(node).split('\n');
        const wrappedLines = manualLines.flatMap((l) => wrapLine(l));

        const maxLines = Math.max(1, Math.floor((node.size.height - 12) / lineHeight));
        let finalLines = wrappedLines;
        if (wrappedLines.length > maxLines) {
          finalLines = wrappedLines.slice(0, maxLines);
          const lastIdx = finalLines.length - 1;
          const ellipsis = '…';
          let last = finalLines[lastIdx];
          while (last.length > 0 && ctx.measureText(last + ellipsis).width > maxTextWidth) {
            last = last.slice(0, -1);
          }
          finalLines[lastIdx] = (last || '').trimEnd() + ellipsis;
        }

        const startY = node.position.y + offsetY - ((finalLines.length - 1) * lineHeight) / 2;
        finalLines.forEach((line, index) => {
          ctx.fillText(line, node.position.x + offsetX, startY + index * lineHeight);
        });
      });

      const dataURL = canvas.toDataURL('image/png');

      let defaultFileName = 'flowchart.png';
      if (currentFilePath) {
        const pathParts = currentFilePath.split(/[/\\]/);
        const fileName = pathParts[pathParts.length - 1];
        if (fileName) {
          const nameWithoutExt = fileName.replace(/\.json$/, '');
          defaultFileName = `${nameWithoutExt}.png`;
        }
      }

      if (window.electronAPI) {
        const result = await window.electronAPI.exportImage(dataURL, 'png', defaultFileName);
        if (result.success) {
          alert('PNG 导出成功');
        } else {
          alert('PNG 导出失败');
        }
      } else {
        const a = document.createElement('a');
        a.href = dataURL;
        a.download = defaultFileName;
        a.click();
      }
    } catch (error) {
      console.error('Failed to export PNG:', error);
      alert('导出 PNG 失败: ' + (error instanceof Error ? error.message : String(error)));
    }
  }, [flowchart, currentFilePath]);

  const handleExportSVG = useCallback(async () => {
    const svg = generateSVG(flowchart);

    if (window.electronAPI) {
      await window.electronAPI.exportImage(svg, 'svg');
    } else {
      const blob = new Blob([svg], { type: 'image/svg+xml' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'flowchart.svg';
      a.click();
      URL.revokeObjectURL(url);
    }
  }, [flowchart]);

  const generateSVG = (fc: Flowchart): string => {
    const padding = 50;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;

    fc.nodes.forEach((node) => {
      minX = Math.min(minX, node.position.x - node.size.width / 2);
      minY = Math.min(minY, node.position.y - node.size.height / 2);
      maxX = Math.max(maxX, node.position.x + node.size.width / 2);
      maxY = Math.max(maxY, node.position.y + node.size.height / 2);
    });

    const width = maxX - minX + padding * 2;
    const height = maxY - minY + padding * 2;
    const offsetX = -minX + padding;
    const offsetY = -minY + padding;

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`;
    svg += `<rect width="${width}" height="${height}" fill="#f5f5f5"/>`;

    fc.edges.forEach((edge) => {
      const sourceNode = fc.nodes.find((n) => n.id === edge.sourceNodeId);
      const targetNode = fc.nodes.find((n) => n.id === edge.targetNodeId);
      if (!sourceNode || !targetNode) return;

      const sourcePoint = sourceNode.connectionPoints.find((p) => p.id === edge.sourcePointId);
      const targetPoint = targetNode.connectionPoints.find((p) => p.id === edge.targetPointId);
      if (!sourcePoint || !targetPoint) return;

      const x1 = sourceNode.position.x + sourcePoint.position.x + offsetX;
      const y1 = sourceNode.position.y + sourcePoint.position.y + offsetY;
      const x2 = targetNode.position.x + targetPoint.position.x + offsetX;
      const y2 = targetNode.position.y + targetPoint.position.y + offsetY;

      const dx = x2 - x1;
      const controlX1 = x1 + dx * 0.5;
      const controlY1 = y1;
      const controlX2 = x2 - dx * 0.5;
      const controlY2 = y2;

      svg += `<path d="M ${x1} ${y1} C ${controlX1} ${controlY1}, ${controlX2} ${controlY2}, ${x2} ${y2}" 
        stroke="#666" stroke-width="2" fill="none" marker-end="url(#arrowhead)"/>`;
    });

    svg += `<defs><marker id="arrowhead" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto">
      <polygon points="0 0, 10 3, 0 6" fill="#666"/>
    </marker></defs>`;

    fc.nodes.forEach((node) => {
      const x = node.position.x - node.size.width / 2 + offsetX;
      const y = node.position.y - node.size.height / 2 + offsetY;
      svg += `<rect x="${x}" y="${y}" width="${node.size.width}" height="${node.size.height}" 
        fill="${node.backgroundColor}" stroke="#1976d2" stroke-width="2" rx="8"/>`;
      const nodeText = getNodeDisplayText(node).replace(/\n/g, ' ');
      svg += `<text x="${node.position.x + offsetX}" y="${node.position.y + offsetY}" 
        text-anchor="middle" dominant-baseline="middle" font-size="14" font-weight="500" fill="#333">${escapeXML(
        nodeText
      )}</text>`;
    });

    svg += '</svg>';
    return svg;
  };

  const escapeXML = (str: string): string => {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  };

  // For PropertyPanel: show properties of first selected node (or null if none)
  const selectedNodeId = selectedNodeIds.size > 0 ? Array.from(selectedNodeIds)[0] : null;
  const selectedNode = flowchart.nodes.find((n) => n.id === selectedNodeId) || null;
  const selectedEdge = flowchart.edges.find((e) => e.id === selectedEdgeId) || null;

  return (
    <div className="appShell">
      <Toolbar
        onUndo={handleUndo}
        canUndo={canUndo}
        onRedo={handleRedo}
        canRedo={canRedo}
        onSave={() => handleSave()}
        onLoad={() => files.open()}
        onSaveAs={() => files.save('as')}
        onExportSource={() => files.save('export')}
        onImport={() => files.open(undefined, true)}
        onNew={files.newFile}
        onRecover={files.showRecovery}
        draftCount={files.draftCount}
        dirty={files.dirty}
        title={flowchart.plot.title}
        onExportPNG={handleExportPNG}
        onExportSVG={handleExportSVG}
        currentFilePath={currentFilePath}
      />
      {files.modal}
      <div className="workbench">
        <div className="paneLeft">
          <FileExplorer
            projectPath={files.project}
            onNewProject={() => files.folder(true)}
            onOpenProject={() => files.folder()}
            onLoadFile={file => files.open(file)}
            revision={files.revision}
            currentPath={files.path}
            onFilePathChanged={files.renamed}
          />
        </div>
        <div ref={canvasRef} className="paneCenter">
          <Canvas
            key={files.session}
            flowchart={flowchart}
            selectedNodeIds={selectedNodeIds}
            selectedEdgeId={selectedEdgeId}
            onNodeSelect={handleNodeSelect}
            onNodesSelect={selectNodes}
            onClearSelection={clearSelection}
            onEdgeSelect={handleEdgeSelect}
            onNodeMove={handleNodeMove}
            onNodeUpdate={handleNodeUpdate}
            onEdgeDelete={handleEdgeDelete}
            connectingFrom={connectingFrom}
            onConnectionStart={handleConnectionStart}
            onConnectionEnd={handleConnectionEnd}
            onConnectionCancel={handleConnectionCancel}
            onViewStateChange={(viewState) => {
              canvasViewStateRef.current = viewState;
              files.setViewport(viewState);
            }}
            onMouseMove={(pos) => {
              lastMouseCanvasPosRef.current = pos;
            }}
            initialViewState={canvasViewStateRef.current || undefined}
            canvasRef={canvasRef}
            onNodeInteractionStart={startTransaction}
            onNodeInteractionEnd={commitTransaction}
          />
          <button
            className="fabAddNode"
            title="添加节点"
            onClick={(e) => {
              e.stopPropagation();
              handleAddNode();
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            +
          </button>
        </div>
        <div className="paneRight">
          <PropertyPanel key={files.session}
            plot={flowchart.plot}
            onPlotChange={plot => setStateWithHistory({ ...flowchartRef.current, plot })}
            node={selectedNode}
            edge={selectedEdge}
            onNodeUpdate={(nodeId, updates) => handleNodeUpdate(nodeId, updates)}
            onNodeDelete={handleNodeDelete}
            onEdgeUpdate={handleEdgeUpdate}
            onEdgeDelete={handleEdgeDelete}
          />
        </div>
      </div>
      <div className="plot-status" role="status">
        <span>{files.dirty ? '未保存' : files.path ? '已保存' : '新建草稿'}　{files.notice}</span>
        <span>{flowchart.nodes.length} 个节点　{flowchart.edges.length} 条连线</span>
      </div>
    </div>
  );
}

export default App;
