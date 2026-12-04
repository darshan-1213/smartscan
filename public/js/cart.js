// cart.js - Cart management and display

let cartItemsCache = [];

async function loadCart() {
  try {
    const res = await fetch('/api/cart', { credentials: 'include' });
    const data = await res.json();
    cartItemsCache = data.items || [];
    
    const cartItemsDiv = document.getElementById('cartItems');
    const totalItemsSpan = document.getElementById('totalItems');
    const totalWeightSpan = document.getElementById('totalWeight');
    const totalAmountSpan = document.getElementById('totalAmount');
    const cartCountSpan = document.getElementById('cartCount');

    if (!cartItemsCache || cartItemsCache.length === 0) {
      cartItemsDiv.innerHTML = '<div class="text-center text-muted py-4">Your cart is empty</div>';
      totalItemsSpan.innerText = '0';
      totalWeightSpan.innerText = '0g';
      totalAmountSpan.innerText = '₹0';
      if (cartCountSpan) cartCountSpan.innerText = '0';
      updateSidebarCartBadge();
      return;
    }

    let html = '';
    let totalItems = 0;
    let totalWeight = 0;
    let totalAmount = 0;

    for (const item of cartItemsCache) {
      totalItems += item.quantity;
      totalWeight += item.weight_grams * item.quantity;
      totalAmount += item.price * item.quantity;
      html += `
        <div class="cart-item" data-id="${item.id}">
          <div>
            <div class="fw-bold">${escapeHtml(item.name)}</div>
            <small class="text-muted">${item.weight_grams}g × ${item.quantity}</small>
          </div>
          <div class="text-end">
            <div>₹${(item.price * item.quantity).toFixed(2)}</div>
            <div class="cart-item-actions mt-1">
              <button class="btn btn-sm btn-outline-secondary" onclick="updateItemQuantity(${item.id}, ${item.quantity - 1})">-</button>
              <span class="mx-1">${item.quantity}</span>
              <button class="btn btn-sm btn-outline-secondary" onclick="updateItemQuantity(${item.id}, ${item.quantity + 1})">+</button>
              <button class="btn btn-sm btn-outline-danger ms-2" onclick="removeItem(${item.id})">🗑️</button>
            </div>
          </div>
        </div>
      `;
    }

    cartItemsDiv.innerHTML = html;
    totalItemsSpan.innerText = totalItems;
    totalWeightSpan.innerText = `${totalWeight}g`;
    totalAmountSpan.innerText = `₹${totalAmount.toFixed(2)}`;
    if (cartCountSpan) cartCountSpan.innerText = totalItems;
    updateSidebarCartBadge();
  } catch (err) {
    console.error(err);
    document.getElementById('cartItems').innerHTML = '<div class="text-danger">Error loading cart</div>';
  }
}

async function updateItemQuantity(id, newQuantity) {
  if (newQuantity < 0) return;
  try {
    const res = await fetch(`/api/cart/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity: newQuantity }),
      credentials: 'include'
    });
    
    if (res.ok) {
      await loadCart();
      showToast(newQuantity === 0 ? 'Item removed' : 'Quantity updated', 'success');
    }
  } catch (err) {
    console.error(err);
    showToast('Error updating quantity', 'danger');
  }
}

async function removeItem(id) {
  try {
    const res = await fetch(`/api/cart/${id}`, { 
      method: 'DELETE', 
      credentials: 'include' 
    });
    
    if (res.ok) {
      await loadCart();
      showToast('Item removed', 'success');
    }
  } catch (err) {
    console.error(err);
    showToast('Error removing item', 'danger');
  }
}

async function updateSidebarCartBadge() {
  try {
    const res = await fetch('/api/cart', { credentials: 'include' });
    const data = await res.json();
    const totalItems = data.items?.reduce((sum, i) => sum + i.quantity, 0) || 0;
    const badge = document.getElementById('sidebarCartBadge');
    if (badge) {
      if (totalItems > 0) {
        badge.style.display = 'inline-block';
        badge.innerText = totalItems;
      } else {
        badge.style.display = 'none';
      }
    }
  } catch (err) {
    console.error(err);
  }
}

async function loadProducts() {
  try {
    const res = await fetch('/api/products');
    const products = await res.json();
    const grid = document.getElementById('productsGrid');
    if (grid) {
      grid.innerHTML = products.map(p => `
        <div class="product-item" onclick="addProductByBarcode('${p.barcode}')">
          <div class="product-emoji">${p.image || '📦'}</div>
          <div class="small fw-bold">${escapeHtml(p.name)}</div>
          <div class="text-primary fw-bold">₹${p.price}</div>
        </div>
      `).join('');
    }
  } catch (err) { 
    console.error('Error loading products:', err); 
  }
}

async function addProductToCart(barcode) {
  try {
    const res = await fetch('/api/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ barcode }),
      credentials: 'include'
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast(`✓ Added: ${data.product.name} - ₹${data.product.price}`, 'success');
      loadCart();
    } else {
      showToast(data.error || 'Product not found', 'danger');
    }
  } catch (err) {
    showToast('Network error', 'danger');
  }
}

async function addProductByBarcode(barcode) {
  await addProductToCart(barcode);
  showToast('Product added to cart!', 'success');
  loadCart();
  updateSidebarCartBadge();
}

function showToast(msg, type) {
  const toast = document.getElementById('toast');
  if (toast) {
    toast.textContent = msg;
    toast.style.background = type === 'danger' ? '#dc3545' : '#28a745';
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
  }
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Make functions available globally
window.loadCart = loadCart;
window.updateItemQuantity = updateItemQuantity;
window.removeItem = removeItem;
window.loadProducts = loadProducts;
window.addProductToCart = addProductToCart;
window.addProductByBarcode = addProductByBarcode;
window.updateSidebarCartBadge = updateSidebarCartBadge;