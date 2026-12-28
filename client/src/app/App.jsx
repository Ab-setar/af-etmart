import { Link, Route, Routes } from 'react-router-dom';
import AccountPage from '../features/auth/AccountPage.jsx';
import LoginPage from '../features/auth/LoginPage.jsx';
import RegisterPage from '../features/auth/RegisterPage.jsx';
import RequireAuth from '../features/auth/RequireAuth.jsx';
import ProductPage from '../features/catalog/ProductPage.jsx';
import ProductsPage from '../features/catalog/ProductsPage.jsx';
import StorePage from '../features/catalog/StorePage.jsx';
import AddressesPage from '../features/addresses/AddressesPage.jsx';
import CartPage from '../features/cart/CartPage.jsx';
import CheckoutPage from '../features/orders/CheckoutPage.jsx';
import OrderPage from '../features/orders/OrderPage.jsx';
import OrdersPage from '../features/orders/OrdersPage.jsx';
import Layout from './Layout.jsx';

function NotFound() {
  return (
    <section>
      <h1 className="text-2xl font-bold">Page not found</h1>
      <Link to="/" className="mt-4 inline-block text-emerald-800 underline">
        Back to the home page
      </Link>
    </section>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<ProductsPage />} />
        <Route path="/products/:id" element={<ProductPage />} />
        <Route path="/stores/:slug" element={<StorePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route element={<RequireAuth />}>
          <Route path="/account" element={<AccountPage />} />
          <Route path="/account/addresses" element={<AddressesPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/orders/:id" element={<OrderPage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
