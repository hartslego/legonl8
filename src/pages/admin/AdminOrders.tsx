import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { supabase } from '../../lib/supabase';
import { Order } from '../../types';
import { X, MapPin, Save, ChevronDown, ChevronRight, Package, Mail, AlertCircle, Merge, Loader2 } from 'lucide-react';

interface EditingOrder {
  id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  shipping_address: string;
  shipping_city: string;
  shipping_postal_code: string;
  shipping_country: string;
}

export function AdminOrders() {
  const { isAdmin, loading: authLoading } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingOrder, setEditingOrder] = useState<EditingOrder | null>(null);
  const [saving, setSaving] = useState(false);
  const [expandedOrders, setExpandedOrders] = useState<Set<string>>(new Set());
  const [duplicateGroups, setDuplicateGroups] = useState<Order[][]>([]);
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [sendingEmail, setSendingEmail] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;

    if (!isAdmin) {
      navigate('/');
      return;
    }
    loadOrders();
  }, [isAdmin, authLoading, navigate]);

  const loadOrders = async () => {
    const { data } = await supabase
      .from('orders')
      .select(`
        *,
        items:order_items(
          id,
          product_id,
          quantity,
          price_at_purchase,
          product_name
        )
      `)
      .order('created_at', { ascending: false });
    setOrders(data || []);
    detectDuplicates(data || []);
    setLoading(false);
  };

  const detectDuplicates = (allOrders: Order[]) => {
    const groups: Order[][] = [];
    const processed = new Set<string>();

    allOrders.forEach((order, index) => {
      if (processed.has(order.id)) return;

      const duplicates = allOrders.filter((other, otherIndex) => {
        if (index === otherIndex || processed.has(other.id)) return false;

        const sameEmail = order.customer_email?.toLowerCase() === other.customer_email?.toLowerCase();
        const sameName = order.customer_name?.toLowerCase() === other.customer_name?.toLowerCase();
        const similarAmount = Math.abs(order.total_amount - other.total_amount) < 0.01;

        const orderTime = new Date(order.created_at).getTime();
        const otherTime = new Date(other.created_at).getTime();
        const timeDiff = Math.abs(orderTime - otherTime);
        const within30Minutes = timeDiff < 30 * 60 * 1000;

        const sameItemCount = order.items?.length === other.items?.length;

        return sameEmail && similarAmount && within30Minutes && sameItemCount;
      });

      if (duplicates.length > 0) {
        const group = [order, ...duplicates];
        groups.push(group);
        group.forEach(o => processed.add(o.id));
      }
    });

    setDuplicateGroups(groups);
  };

  const mergeDuplicateOrders = async (group: Order[]) => {
    if (group.length < 2) return;

    const confirmed = window.confirm(
      `Merge ${group.length} duplicate orders? The first order will be kept and others will be marked as cancelled.`
    );

    if (!confirmed) return;

    try {
      const keepOrder = group[0];
      const duplicateIds = group.slice(1).map(o => o.id);

      await supabase
        .from('orders')
        .update({ status: 'cancelled' })
        .in('id', duplicateIds);

      await loadOrders();
      alert('Duplicate orders have been cancelled. The primary order is kept active.');
    } catch (err) {
      console.error('Error merging duplicates:', err);
      alert('Failed to merge orders. Please try again.');
    }
  };

  const sendOrderConfirmation = async (orderId: string) => {
    setSendingEmail(orderId);
    try {
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-order-confirmation`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          },
          body: JSON.stringify({ orderId }),
        }
      );

      if (!response.ok) {
        throw new Error('Failed to send email');
      }

      alert('Order confirmation email sent successfully!');
    } catch (err) {
      console.error('Error sending email:', err);
      alert('Failed to send confirmation email. Please try again.');
    } finally {
      setSendingEmail(null);
    }
  };

  const toggleOrderExpanded = (orderId: string) => {
    const newExpanded = new Set(expandedOrders);
    if (newExpanded.has(orderId)) {
      newExpanded.delete(orderId);
    } else {
      newExpanded.add(orderId);
    }
    setExpandedOrders(newExpanded);
  };

  const updateStatus = async (orderId: string, status: string) => {
    await supabase.from('orders').update({ status }).eq('id', orderId);
    loadOrders();
  };

  const openEditModal = (order: Order) => {
    setEditingOrder({
      id: order.id,
      customer_name: order.customer_name || '',
      customer_email: order.customer_email || '',
      customer_phone: order.customer_phone || '',
      shipping_address: order.shipping_address || '',
      shipping_city: order.shipping_city || '',
      shipping_postal_code: order.shipping_postal_code || '',
      shipping_country: order.shipping_country || '',
    });
  };

  const saveOrderDetails = async () => {
    if (!editingOrder) return;
    setSaving(true);
    await supabase.from('orders').update({
      customer_name: editingOrder.customer_name,
      customer_email: editingOrder.customer_email,
      customer_phone: editingOrder.customer_phone,
      shipping_address: editingOrder.shipping_address,
      shipping_city: editingOrder.shipping_city,
      shipping_postal_code: editingOrder.shipping_postal_code,
      shipping_country: editingOrder.shipping_country,
    }).eq('id', editingOrder.id);
    setSaving(false);
    setEditingOrder(null);
    loadOrders();
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'incomplete': return 'bg-orange-100 text-orange-800 border border-orange-300';
      case 'pending': return 'bg-yellow-100 text-yellow-800';
      case 'pending_payment': return 'bg-amber-100 text-amber-800';
      case 'processing': return 'bg-blue-100 text-blue-800';
      case 'shipped': return 'bg-purple-100 text-purple-800';
      case 'delivered': return 'bg-green-100 text-green-800';
      case 'cancelled': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusLabel = (status: string) => {
    const translated = t(`orders.${status}`);
    if (translated !== `orders.${status}`) {
      return translated;
    }
    switch (status) {
      case 'incomplete': return 'Incomplete (Not Confirmed)';
      case 'pending_payment': return 'Pending Payment';
      default: return status.charAt(0).toUpperCase() + status.slice(1);
    }
  };

  if (!isAdmin) return null;

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <h1 className="text-4xl font-bold text-gray-900 mb-8">Manage Orders</h1>

        {duplicateGroups.length > 0 && (
          <div className="mb-6 bg-amber-50 border border-amber-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-amber-600" />
                <h2 className="text-lg font-semibold text-amber-900">
                  {duplicateGroups.length} Duplicate Order Group{duplicateGroups.length !== 1 ? 's' : ''} Detected
                </h2>
              </div>
              <button
                onClick={() => setShowDuplicates(!showDuplicates)}
                className="text-sm text-amber-700 hover:text-amber-900 font-medium"
              >
                {showDuplicates ? 'Hide' : 'Show'} Details
              </button>
            </div>

            {showDuplicates && (
              <div className="space-y-3 mt-4">
                {duplicateGroups.map((group, groupIndex) => (
                  <div key={groupIndex} className="bg-white rounded-lg border border-amber-200 p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <p className="font-semibold text-gray-900">{group[0].customer_name}</p>
                        <p className="text-sm text-gray-600">{group[0].customer_email}</p>
                        <p className="text-sm text-gray-500 mt-1">{group.length} duplicate orders found</p>
                      </div>
                      <button
                        onClick={() => mergeDuplicateOrders(group)}
                        className="flex items-center gap-2 px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition-colors"
                      >
                        <Merge className="w-4 h-4" />
                        Merge & Cancel Duplicates
                      </button>
                    </div>
                    <div className="space-y-2">
                      {group.map((order, idx) => (
                        <div key={order.id} className="flex items-center justify-between text-sm bg-gray-50 p-2 rounded">
                          <div className="flex items-center gap-3">
                            <span className={`px-2 py-1 rounded text-xs font-medium ${idx === 0 ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-700'}`}>
                              {idx === 0 ? 'Keep' : 'Cancel'}
                            </span>
                            <span className="font-mono font-medium">{order.order_number}</span>
                            <span className="text-gray-500">{new Date(order.created_at).toLocaleString()}</span>
                          </div>
                          <span className="font-semibold">€{order.total_amount.toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {loading ? (
          <p>Loading...</p>
        ) : (
          <div className="bg-white rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase w-8"></th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Reference #</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Customer</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Products</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Date</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Total</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Payment</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {orders.map((order) => {
                    const isExpanded = expandedOrders.has(order.id);
                    const itemCount = order.items?.length || 0;

                    const isIncomplete = order.status === 'incomplete';

                    return (
                      <>
                        <tr key={order.id} className={`hover:bg-gray-50 ${isIncomplete ? 'bg-orange-50/50' : ''}`}>
                          <td className="px-4 py-4">
                            <button
                              onClick={() => toggleOrderExpanded(order.id)}
                              className="p-1 hover:bg-gray-200 rounded transition-colors"
                              title="Show products"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-gray-600" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-gray-600" />
                              )}
                            </button>
                          </td>
                          <td className="px-4 py-4">
                            <span className="text-sm font-mono font-bold text-gray-900 bg-gray-100 px-2 py-1 rounded">
                              {order.order_number || order.id.slice(0, 8)}
                            </span>
                          </td>
                          <td className="px-4 py-4">
                            <div className="text-sm font-medium text-gray-900">{order.customer_name || '-'}</div>
                            <div className="text-xs text-gray-500">{order.customer_email || '-'}</div>
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex items-center gap-2">
                              <Package className="w-4 h-4 text-gray-400" />
                              <span className="text-sm text-gray-600">{itemCount} item{itemCount !== 1 ? 's' : ''}</span>
                            </div>
                          </td>
                          <td className="px-4 py-4 text-sm text-gray-600">{new Date(order.created_at).toLocaleDateString()}</td>
                          <td className="px-4 py-4 text-sm font-semibold">{order.total_amount.toFixed(2)} EUR</td>
                          <td className="px-4 py-4">
                            <span className={`text-xs font-medium px-2 py-1 rounded ${
                              order.payment_method === 'bank_transfer' ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-800'
                            }`}>
                              {order.payment_method === 'bank_transfer' ? 'Bank Transfer' : order.payment_method || 'N/A'}
                            </span>
                          </td>
                          <td className="px-4 py-4">
                            <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getStatusColor(order.status)}`}>
                              {getStatusLabel(order.status)}
                            </span>
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex items-center gap-2">
                              <select
                                value={order.status}
                                onChange={(e) => updateStatus(order.id, e.target.value)}
                                className="text-sm border border-gray-300 rounded-lg px-3 py-1 focus:ring-2 focus:ring-blue-500"
                              >
                                <option value="incomplete">Incomplete</option>
                                <option value="pending">Pending</option>
                                <option value="pending_payment">Pending Payment</option>
                                <option value="processing">Processing</option>
                                <option value="shipped">Shipped</option>
                                <option value="delivered">Delivered</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                              <button
                                onClick={() => sendOrderConfirmation(order.id)}
                                disabled={sendingEmail === order.id}
                                className="p-2 text-gray-600 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors disabled:opacity-50"
                                title="Resend Order Confirmation Email"
                              >
                                {sendingEmail === order.id ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Mail className="w-4 h-4" />
                                )}
                              </button>
                              <button
                                onClick={() => openEditModal(order)}
                                className="p-2 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                title="Edit Address"
                              >
                                <MapPin className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isExpanded && order.items && order.items.length > 0 && (
                          <tr key={`${order.id}-items`}>
                            <td colSpan={9} className="px-4 py-4 bg-gray-50">
                              <div className="space-y-2">
                                <h4 className="text-sm font-semibold text-gray-700 mb-3">Order Items:</h4>
                                <div className="space-y-2">
                                  {order.items.map((item, idx) => (
                                    <div key={item.id} className="flex items-center justify-between bg-white p-3 rounded-lg border border-gray-200">
                                      <div className="flex items-center gap-3">
                                        <span className="text-xs font-medium text-gray-500 bg-gray-100 px-2 py-1 rounded">
                                          {idx + 1}
                                        </span>
                                        <div>
                                          <div className="text-sm font-medium text-gray-900">
                                            {item.product_name || 'Unknown Product'}
                                          </div>
                                          <div className="text-xs text-gray-500">
                                            Quantity: {item.quantity}
                                          </div>
                                        </div>
                                      </div>
                                      <div className="text-right">
                                        <div className="text-sm font-semibold text-gray-900">
                                          €{item.price_at_purchase.toFixed(2)}
                                        </div>
                                        <div className="text-xs text-gray-500">
                                          per item
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {editingOrder && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between p-4 border-b">
                <h2 className="text-lg font-semibold">Edit Order Details</h2>
                <button
                  onClick={() => setEditingOrder(null)}
                  className="p-1 hover:bg-gray-100 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Customer Name</label>
                  <input
                    type="text"
                    value={editingOrder.customer_name}
                    onChange={(e) => setEditingOrder({ ...editingOrder, customer_name: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={editingOrder.customer_email}
                    onChange={(e) => setEditingOrder({ ...editingOrder, customer_email: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    value={editingOrder.customer_phone}
                    onChange={(e) => setEditingOrder({ ...editingOrder, customer_phone: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Street Address</label>
                  <input
                    type="text"
                    value={editingOrder.shipping_address}
                    onChange={(e) => setEditingOrder({ ...editingOrder, shipping_address: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">City</label>
                    <input
                      type="text"
                      value={editingOrder.shipping_city}
                      onChange={(e) => setEditingOrder({ ...editingOrder, shipping_city: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Postal Code</label>
                    <input
                      type="text"
                      value={editingOrder.shipping_postal_code}
                      onChange={(e) => setEditingOrder({ ...editingOrder, shipping_postal_code: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Country</label>
                  <input
                    type="text"
                    value={editingOrder.shipping_country}
                    onChange={(e) => setEditingOrder({ ...editingOrder, shipping_country: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
              </div>
              <div className="p-4 border-t bg-gray-50 flex justify-end gap-3">
                <button
                  onClick={() => setEditingOrder(null)}
                  className="px-4 py-2 text-gray-700 hover:bg-gray-200 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={saveOrderDetails}
                  disabled={saving}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
