const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');

// Get inventory statistics
router.get('/stats', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        COUNT(*) as total_items,
        COUNT(DISTINCT supplier_name) as total_suppliers,
        COALESCE(SUM(quantity), 0) as total_quantity,
        COALESCE(SUM(quantity * price), 0) as total_value,
        COALESCE(SUM(
          CASE 
            WHEN (quantity * price) - amount_paid < 0 
            THEN 0 
            ELSE (quantity * price) - amount_paid 
          END
        ), 0) as total_outstanding
      FROM inventory
    `);
    
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Inventory stats error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get all inventory items
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        id,
        supplier_name,
        product_name,
        product_id,
        quantity,
        price,
        payment_status,
        amount_paid,
        balance,
        created_at,
        updated_at
      FROM inventory
      ORDER BY created_at DESC
    `);
    
    res.json(result.rows);
  } catch (err) {
    console.error('Get inventory error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get inventory item by ID
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(`
      SELECT 
        id,
        supplier_name,
        product_name,
        product_id,
        quantity,
        price,
        payment_status,
        amount_paid,
        balance,
        created_at,
        updated_at
      FROM inventory
      WHERE id = $1
    `, [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Inventory item not found' });
    }
    
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Get inventory item error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Search inventory by product name or supplier
router.get('/search/:term', async (req, res) => {
  try {
    const { term } = req.params;
    const result = await pool.query(`
      SELECT 
        id,
        supplier_name,
        product_name,
        product_id,
        quantity,
        price,
        payment_status,
        amount_paid,
        balance,
        created_at,
        updated_at
      FROM inventory
      WHERE 
        LOWER(product_name) LIKE LOWER($1) OR
        LOWER(supplier_name) LIKE LOWER($1) OR
        LOWER(product_id) LIKE LOWER($1)
      ORDER BY created_at DESC
    `, [`%${term}%`]);
    
    res.json(result.rows);
  } catch (err) {
    console.error('Search inventory error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get inventory by supplier
router.get('/supplier/:supplierName', async (req, res) => {
  try {
    const { supplierName } = req.params;
    const result = await pool.query(`
      SELECT 
        id,
        supplier_name,
        product_name,
        product_id,
        quantity,
        price,
        payment_status,
        amount_paid,
        balance,
        created_at,
        updated_at
      FROM inventory
      WHERE LOWER(supplier_name) = LOWER($1)
      ORDER BY created_at DESC
    `, [supplierName]);
    
    res.json(result.rows);
  } catch (err) {
    console.error('Get inventory by supplier error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Update inventory item (manual adjustment)
router.put('/:id', async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    console.log('Updating inventory item:', id, 'with data:', req.body);

    // Get current inventory item first
    const currentResult = await client.query(
      'SELECT * FROM inventory WHERE id = $1',
      [id]
    );

    if (currentResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Inventory item not found' });
    }

    const currentItem = currentResult.rows[0];

    // Extract fields from request body, use current values as defaults
    const { 
      supplier_name = currentItem.supplier_name,
      product_name = currentItem.product_name,
      product_id = currentItem.product_id,
      quantity = currentItem.quantity,
      price = currentItem.price,
      payment_status = currentItem.payment_status,
      amount_paid = currentItem.amount_paid
    } = req.body;

    // Validate quantity if it's being updated
    if (req.body.quantity !== undefined) {
      const newQuantity = parseInt(quantity);
      if (isNaN(newQuantity) || newQuantity < 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Invalid quantity value' });
      }
    }

    // Update inventory item
    const result = await client.query(
      'UPDATE inventory SET supplier_name = $1, product_name = $2, product_id = $3, quantity = $4, price = $5, payment_status = $6, amount_paid = $7, updated_at = CURRENT_TIMESTAMP WHERE id = $8 RETURNING *',
      [supplier_name, product_name, product_id, quantity, price, payment_status, amount_paid, id]
    );

    await client.query('COMMIT');
    console.log('Inventory item updated successfully:', result.rows[0]);
    res.json(result.rows[0]);
    
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Update inventory error:', err);
    res.status(500).json({ error: 'Server error: ' + err.message });
  } finally {
    client.release();
  }
});

// Reduce inventory stock
router.put('/:id/reduce-stock', async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    const { quantity_sold } = req.body;

    if (!quantity_sold || quantity_sold <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Invalid quantity sold' });
    }

    // Get current inventory item
    const currentResult = await client.query(
      'SELECT * FROM inventory WHERE id = $1',
      [id]
    );

    if (currentResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Inventory item not found' });
    }

    const currentItem = currentResult.rows[0];
    const currentQuantity = parseInt(currentItem.quantity) || 0;

    // Check if there's enough stock
    if (currentQuantity < quantity_sold) {
      await client.query('ROLLBACK');
      return res.status(400).json({ 
        error: `Insufficient stock. Available: ${currentQuantity}, Requested: ${quantity_sold}` 
      });
    }

    // Calculate new quantity
    const newQuantity = currentQuantity - quantity_sold;

    // Update inventory quantity
    const result = await client.query(
      'UPDATE inventory SET quantity = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
      [newQuantity, id]
    );

    await client.query('COMMIT');
    
    res.json({
      message: 'Inventory stock updated successfully',
      item: result.rows[0],
      quantity_sold: quantity_sold,
      previous_quantity: currentQuantity,
      new_quantity: newQuantity
    });
    
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Reduce inventory stock error:', err);
    res.status(500).json({ error: 'Server error: ' + err.message });
  } finally {
    client.release();
  }
});

// Delete inventory item (manual removal)
router.delete('/:id', async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;

    // Check if item exists
    const checkResult = await client.query(
      'SELECT id FROM inventory WHERE id = $1',
      [id]
    );

    if (checkResult.rows.length === 0) {
      return res.status(404).json({ error: 'Inventory item not found' });
    }

    // Delete the inventory item
    await client.query('DELETE FROM inventory WHERE id = $1', [id]);

    await client.query('COMMIT');
    res.json({ message: 'Inventory item deleted successfully' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Delete inventory error:', err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// Create return for inventory item
router.post('/:id/return', async (req, res) => {
  const client = await pool.connect();
  
  try {
    console.log('=== INVENTORY RETURN PROCESS STARTED ===');
    console.log('Inventory ID:', req.params.id);
    console.log('Request body:', JSON.stringify(req.body, null, 2));
    
    await client.query('BEGIN');
    console.log('✓ Transaction started');
    
    const { id } = req.params;
    const { 
      return_quantity,
      refund_amount,
      return_reason = 'Inventory return',
      return_notes = ''
    } = req.body;

    // Convert to numbers and validate (same as customers route)
    const returnQty = parseInt(return_quantity);
    const refundAmt = parseFloat(refund_amount);

    // Validate return quantity
    if (!returnQty || isNaN(returnQty) || returnQty <= 0) {
      console.log('❌ Invalid return quantity:', returnQty);
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Return quantity must be a valid number greater than 0' });
    }
    console.log('✓ Return quantity validated:', returnQty);

    // Validate refund amount
    if (isNaN(refundAmt) || refundAmt < 0) {
      console.log('❌ Invalid refund amount:', refundAmt);
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Refund amount must be a valid number and cannot be negative' });
    }
    console.log('✓ Refund amount validated:', refundAmt);

    // Get inventory item details
    const inventoryResult = await client.query(`
      SELECT *
      FROM inventory
      WHERE id = $1
    `, [id]);

    if (inventoryResult.rows.length === 0) {
      console.log('❌ Inventory item not found for ID:', id);
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Inventory item not found' });
    }

    const inventoryItem = inventoryResult.rows[0];
    console.log('✓ Inventory item found:', {
      id: inventoryItem.id,
      name: inventoryItem.product_name,
      supplier: inventoryItem.supplier_name,
      quantity: inventoryItem.quantity,
      price: inventoryItem.price
    });

    // Validate return quantity doesn't exceed current quantity
    if (returnQty > inventoryItem.quantity) {
      console.log('❌ Return quantity exceeds current quantity');
      await client.query('ROLLBACK');
      return res.status(400).json({ 
        error: `Return quantity (${returnQty}) cannot exceed current quantity (${inventoryItem.quantity})` 
      });
    }
    console.log('✓ Return quantity validation passed');

    // Calculate refund amount - use custom amount if provided, otherwise calculate based on unit price
    const calculatedRefundAmount = returnQty * inventoryItem.price;
    const actualRefundAmount = refund_amount !== undefined ? parseFloat(refund_amount) : calculatedRefundAmount;
    console.log('💰 Refund calculation:', {
      calculated: calculatedRefundAmount,
      custom: refund_amount,
      actual: actualRefundAmount
    });

    // Generate unique return ID (same format as customers)
    const returnId = `RET${Date.now()}`;
    const returnDate = new Date().toISOString().split('T')[0];
    console.log('📝 Generated return ID:', returnId, 'Date:', returnDate);

    // Create return record (using same field mapping as customers route)
    console.log('📝 Creating return record...');
    await client.query(`
      INSERT INTO returns (
        return_id, 
        return_type, 
        original_order_id, 
        customer_supplier_name, 
        return_date, 
        total_amount, 
        status, 
        reason, 
        notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    `, [
      returnId,
      'supplier',
      inventoryItem.product_id,
      inventoryItem.supplier_name,
      returnDate,
      actualRefundAmount,
      'completed',
      return_reason,
      return_notes
    ]);
    console.log('✓ Return record created');

    // Create return item record
    console.log('📝 Creating return item record...');
    await client.query(`
      INSERT INTO return_items (
        return_id,
        product_name,
        product_id,
        quantity,
        unit_price,
        total_price
      ) VALUES ($1, $2, $3, $4, $5, $6)
    `, [
      returnId,
      inventoryItem.product_name,
      inventoryItem.product_id,
      returnQty,
      inventoryItem.price,
      actualRefundAmount
    ]);
    console.log('✓ Return item record created');

    // Update inventory item quantity and recalculate amounts
    const newQuantity = inventoryItem.quantity - returnQty;
    const newTotalAmount = newQuantity * inventoryItem.price;
    
    // Adjust amount paid - subtract the actual refund amount from current amount paid
    const newAmountPaid = Math.max(0, inventoryItem.amount_paid - actualRefundAmount);
    
    // Determine new payment status
    let newPaymentStatus;
    if (newAmountPaid <= 0 || newTotalAmount <= 0) {
      newPaymentStatus = 'unpaid';
    } else if (Math.abs(newAmountPaid - newTotalAmount) < 0.01) {
      newPaymentStatus = 'fully_paid';
    } else {
      newPaymentStatus = 'partially_paid';
    }

    console.log('🔄 Inventory updates:', {
      oldQuantity: inventoryItem.quantity,
      newQuantity: newQuantity,
      oldAmountPaid: inventoryItem.amount_paid,
      newAmountPaid: newAmountPaid,
      newPaymentStatus: newPaymentStatus
    });

    if (newQuantity === 0) {
      console.log('🗑️ Deleting inventory item (quantity = 0)');
      // If all items returned, delete the inventory item
      await client.query('DELETE FROM inventory WHERE id = $1', [id]);
    } else {
      console.log('🔄 Updating inventory item...');
      // Update inventory item with new quantities
      await client.query(`
        UPDATE inventory 
        SET 
          quantity = $1,
          amount_paid = $2,
          payment_status = $3,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $4
      `, [newQuantity, newAmountPaid, newPaymentStatus, id]);
      console.log('✓ Inventory item updated');
    }

    console.log('💾 Committing transaction...');
    await client.query('COMMIT');
    console.log('✅ Transaction committed successfully');

    // Prepare response data - THIS WAS MISSING!
    const responseData = {
      success: true,
      message: 'Inventory return processed successfully',
      returnId: returnId,
      refundAmount: actualRefundAmount,
      returnQuantity: returnQty,
      itemUpdated: newQuantity > 0,
      newQuantity: newQuantity
    };

    console.log('📤 Sending response:', responseData);
    console.log('=== INVENTORY RETURN PROCESS COMPLETED ===');
    
    // THIS WAS THE MISSING PIECE!
    res.status(200).json(responseData);

  } catch (err) {
    console.log('❌ ERROR in inventory return process:', err);
    console.log('Error stack:', err.stack);
    await client.query('ROLLBACK');
    console.log('🔄 Transaction rolled back');
    console.error('Process inventory return error:', err);
    res.status(500).json({ error: 'Server error processing return: ' + err.message });
  } finally {
    console.log('🔌 Releasing database client');
    client.release();
    console.log('=== INVENTORY RETURN PROCESS ENDED ===');
  }
});

// Add this route to handle inventory returns
router.post('/return', async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const { 
      id,
      return_quantity,
      refund_amount,
      return_reason,
      return_notes,
      original_quantity,
      original_price,
      supplier_name,
      product_name,
      product_code
    } = req.body;

    // Update inventory quantity
    const newQuantity = original_quantity - return_quantity;
    
    await client.query(
      'UPDATE inventory SET quantity = $1 WHERE id = $2',
      [newQuantity, id]
    );

    // Insert return record
    await client.query(`
      INSERT INTO returns (
        type,
        original_id,
        customer_supplier_name,
        product_name,
        product_code,
        quantity,
        unit_price,
        total_amount,
        reason,
        notes,
        status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    `, [
      'inventory',
      id,
      supplier_name,
      product_name,
      product_code,
      return_quantity,
      original_price,
      refund_amount,
      return_reason,
      return_notes,
      'completed'
    ]);

    await client.query('COMMIT');
    res.json({ success: true, message: 'Return processed successfully' });
    
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Process inventory return error:', err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

module.exports = router;