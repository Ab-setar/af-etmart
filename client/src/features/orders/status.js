export const STATUS_LABELS = {
  pending: 'Waiting for the seller',
  confirmed: 'Confirmed',
  dispatched: 'On the way',
  delivery_failed: 'Delivery failed',
  delivered: 'Delivered',
  rejected: 'Rejected by the seller',
  cancelled: 'Cancelled',
};

export const statusLabel = (status) => STATUS_LABELS[status] ?? status;
