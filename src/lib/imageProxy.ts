/**
 * Image Proxy Utility
 * 
 * This module provides cross-origin image loading support for the preview iframe.
 * Since WebContainers run on a different origin (*.webcontainer.io) under COEP,
 * external images without CORS headers get blocked.
 * 
 * Solution: The preview requests images through postMessage to the parent frame,
 * which fetches them via the server-side proxy and returns the data as base64.
 */

/**
 * Script to inject into the preview iframe (inside WebContainer project).
 * This script:
 * 1. Intercepts external image loads that fail due to COEP
 * 2. Requests the image from the parent frame via postMessage
 * 3. Receives the image as a data URL and applies it
 */
export const IMAGE_PROXY_SCRIPT = `
(function() {
  // Prevent multiple injections
  if (window.__IMAGE_PROXY_ACTIVE__) return;
  window.__IMAGE_PROXY_ACTIVE__ = true;

  console.log('[ImageProxy] Initializing image proxy...');

  // Track images we've processed
  const processedImages = new WeakSet();
  const pendingRequests = new Map();
  let requestId = 0;

  // Check if URL is external (cross-origin)
  function isExternalUrl(url) {
    if (!url) return false;
    if (url.startsWith('data:') || url.startsWith('blob:')) return false;
    if (url.startsWith('/') || url.startsWith('./') || url.startsWith('../')) return false;
    try {
      const urlObj = new URL(url, window.location.origin);
      // If the URL origin is different from our origin, it's external
      return urlObj.origin !== window.location.origin;
    } catch {
      return false;
    }
  }

  // Handle image load errors (which happen due to COEP)
  function handleImageError(img) {
    const src = img.getAttribute('data-original-src') || img.src;
    if (!src || !isExternalUrl(src) || processedImages.has(img)) return;
    
    processedImages.add(img);
    
    // Store original src
    if (!img.getAttribute('data-original-src')) {
      img.setAttribute('data-original-src', src);
    }

    // Request image from parent frame
    const id = ++requestId;
    pendingRequests.set(id, img);

    console.log('[ImageProxy] Requesting image via parent:', src);
    window.parent.postMessage({
      type: 'IMAGE_PROXY_REQUEST',
      payload: { id, url: src }
    }, '*');
  }

  // Process an image element
  function processImage(img) {
    if (processedImages.has(img)) return;
    
    const src = img.src || img.getAttribute('src');
    if (!src || !isExternalUrl(src)) return;

    // Store original src
    img.setAttribute('data-original-src', src);
    
    // Add error handler to catch COEP blocks
    img.addEventListener('error', function() {
      handleImageError(img);
    }, { once: true });

    // If image hasn't loaded yet and is external, proactively request it
    if (!img.complete && !img.naturalWidth) {
      handleImageError(img);
    }
  }

  // Process all images
  function processAllImages() {
    document.querySelectorAll('img').forEach(processImage);
  }

  // Listen for proxy responses from parent
  window.addEventListener('message', function(e) {
    if (!e.data || e.data.type !== 'IMAGE_PROXY_RESPONSE') return;

    const { id, success, dataUrl, error } = e.data.payload || {};
    const img = pendingRequests.get(id);
    
    if (img) {
      pendingRequests.delete(id);
      
      if (success && dataUrl) {
        console.log('[ImageProxy] Received image data, applying to element');
        img.src = dataUrl;
      } else {
        console.warn('[ImageProxy] Failed to load image:', error);
        // Keep the broken image or set a placeholder
      }
    }
  });

  // Observe DOM for new images
  const observer = new MutationObserver(function(mutations) {
    mutations.forEach(function(mutation) {
      mutation.addedNodes.forEach(function(node) {
        if (node.nodeType === 1) {
          if (node.tagName === 'IMG') {
            processImage(node);
          }
          const imgs = node.querySelectorAll && node.querySelectorAll('img');
          if (imgs) imgs.forEach(processImage);
        }
      });
    });
  });

  // Start when DOM is ready
  function init() {
    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true
      });
      processAllImages();
      console.log('[ImageProxy] Image proxy initialized');
    } else {
      setTimeout(init, 50);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Re-scan periodically for dynamically loaded images
  setInterval(processAllImages, 2000);
})();
`;

/**
 * Check if a URL is external (for use in the parent frame)
 */
export function isExternalUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('data:') || url.startsWith('blob:')) return false;
  if (url.startsWith('/') || url.startsWith('./') || url.startsWith('../')) return false;
  
  try {
    const urlObj = new URL(url, window.location.origin);
    return urlObj.origin !== window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Fetch an image and return it as a data URL.
 * Uses the server-side proxy to bypass COEP restrictions.
 */
export async function fetchImageAsDataUrl(url: string): Promise<string> {
  // Use the server-side proxy endpoint
  const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(url)}`;
  
  const response = await fetch(proxyUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch image: ${response.status}`);
  }
  
  const blob = await response.blob();
  
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
