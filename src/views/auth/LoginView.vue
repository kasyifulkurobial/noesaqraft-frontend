<script setup lang="ts">
import { APP_NAME } from '@/lib/brand';
import { ref } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();

// The seeded demo accounts exist in development only: a production build neither pre-fills them nor lists them
const isDev = import.meta.env.DEV;
const email = ref(isDev ? 'admin@nusa.erp' : '');
const password = ref(isDev ? 'Admin123!' : '');
const showPassword = ref(false);
const isLoading = ref(false);
const errorMessage = ref<string | null>(null);

async function handleLogin() {
  if (!email.value || !password.value) {
    errorMessage.value = 'Enter your email and password.';
    return;
  }

  isLoading.value = true;
  errorMessage.value = null;

  try {
    const result = await authStore.login(email.value.trim(), password.value);
    if (result.success) {
      const redirectPath = (route.query.redirect as string) || '/';
      router.push(redirectPath);
    } else {
      errorMessage.value = result.message || 'Login failed. Check your email and password.';
    }
  } catch (err: any) {
    errorMessage.value = err.message || 'A system error occurred while signing in.';
  } finally {
    isLoading.value = false;
  }
}

/** Honeycomb on the brand panel (2-3-2), the shape of the logo; the empty entry is the logo itself. */
const honeycomb = [
  [
    { icon: 'mdi-cart-outline', name: 'Sales' },
    { icon: 'mdi-truck-outline', name: 'Purchase' },
  ],
  [
    { icon: 'mdi-package-variant-closed', name: 'Inventory' },
    { icon: '', name: 'logo' },
    { icon: 'mdi-calculator-variant-outline', name: 'Accounting' },
  ],
  [
    { icon: 'mdi-point-of-sale', name: 'Point of Sale' },
    { icon: 'mdi-receipt-text-outline', name: 'Invoicing' },
  ],
];

function fillCredentials(fillEmail: string, fillPass: string) {
  email.value = fillEmail;
  password.value = fillPass;
  errorMessage.value = null;
}
</script>

<template>
  <main class="login-canvas">
    <div class="login">
      <aside class="brand-side">
        <div>
          <p class="brand-title">Every part of your business, connected.</p>
          <p class="brand-text">One flow from quotation to journal entry.</p>
        </div>
        <div class="honeycomb">
          <div v-for="(row, i) in honeycomb" :key="i" class="hex-row">
            <div v-for="(item, j) in row" :key="item.name" class="hex" :class="{ 'hex--logo': !item.icon }" :style="{ '--delay': `${(i + j) * 90}ms` }">
              <img v-if="!item.icon" src="/logo.jpeg" alt="" />
              <template v-else>
                <v-icon :icon="item.icon" size="28" />
                <span>{{ item.name }}</span>
              </template>
            </div>
          </div>
        </div>
      </aside>

      <section class="form-side">
        <div class="form-box">
          <div class="brand-logo"><img src="/logo_text.jpeg" :alt="APP_NAME" /></div>

          <h1 class="heading">Sign in to {{ APP_NAME }}</h1>
          <p class="subheading">Use your registered company email.</p>

          <v-alert v-if="errorMessage" type="error" variant="tonal" density="comfortable" class="mb-4" closable @click:close="errorMessage = null">
            {{ errorMessage }}
          </v-alert>

          <form @submit.prevent="handleLogin">
            <label for="login-email" class="field-label">Work email</label>
            <div class="field">
              <input id="login-email" v-model="email" type="email" required autocomplete="email" placeholder="name@company.co.id" :disabled="isLoading" />
            </div>

            <label for="login-password" class="field-label">Password</label>
            <div class="field">
              <input id="login-password" v-model="password" :type="showPassword ? 'text' : 'password'" required autocomplete="current-password" placeholder="Enter your password" :disabled="isLoading" />
              <button type="button" class="eye" aria-label="Show or hide password" :aria-pressed="showPassword" @click="showPassword = !showPassword">
                <v-icon :icon="showPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'" size="20" />
              </button>
            </div>

            <button type="submit" class="submit" :disabled="isLoading">
              <v-progress-circular v-if="isLoading" indeterminate size="18" width="2" class="mr-2" />
              {{ isLoading ? 'Signing in…' : 'Sign in' }}
            </button>
          </form>

          <div v-if="isDev" class="demo">
            <span>Demo (development only):</span>
            <button type="button" @click="fillCredentials('admin@nusa.erp', 'Admin123!')">Administrator</button>
            <button type="button" @click="fillCredentials('staff@nusa.erp', 'Staff123!')">Staff</button>
          </div>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.login-canvas {
  width: 100%;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  position: relative;
  isolation: isolate;
  /* soft logo-blue light in two opposite corners */
  background:
    radial-gradient(60% 70% at 0% 0%, rgba(47, 107, 239, 0.22), transparent 70%),
    radial-gradient(55% 65% at 100% 100%, rgba(22, 60, 156, 0.2), transparent 70%),
    var(--erp-background);
}

/* honeycomb lines, faded out behind the card */
.login-canvas::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='97'%3E%3Cpath d='M28 0V16L56 32V65L28 81V97M28 16L0 32V65L28 81' fill='none' stroke='%232f6bef' stroke-opacity='.18'/%3E%3C/svg%3E");
  mask-image: radial-gradient(closest-side, transparent 45%, #000);
}

.login {
  box-shadow: 0 24px 60px rgba(22, 60, 156, 0.14);
  width: 100%;
  max-width: 1120px;
  min-height: 640px;
  display: grid;
  grid-template-columns: 1fr 1.15fr;
  background: #fff; /* the logo file has a white background */
  border: 1px solid var(--erp-border);
  border-radius: 16px;
  overflow: hidden;
}

.brand-side {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 48px;
  padding: 48px;
  position: relative;
  isolation: isolate;
  overflow: hidden;
  background: linear-gradient(160deg, #2f6bef, #163c9c); /* logo blue */
  color: #fff;
  text-align: center;
}

.brand-title {
  max-width: 420px;
  font-size: 30px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.02em;
}

/* two large faint hexagons bleeding off the corners */
.brand-side::before,
.brand-side::after {
  content: '';
  position: absolute;
  z-index: -1;
  width: 320px;
  height: 370px;
  background: rgba(255, 255, 255, 0.06);
  clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
}

.brand-side::before {
  top: -190px;
  right: -120px;
}

.brand-side::after {
  bottom: -200px;
  left: -140px;
}

.brand-text {
  margin-top: 10px;
  font-size: 14px;
  color: rgba(255, 255, 255, 0.8);
}

.honeycomb {
  background: radial-gradient(closest-side, rgba(147, 197, 253, 0.35), transparent);
}

.hex-row {
  display: flex;
  justify-content: center;
  gap: 8px;
}

/* pointy-top hexagons nest into each other */
.hex-row + .hex-row {
  margin-top: -24px;
}

.hex {
  width: 116px;
  height: 134px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 500;
  background: rgba(255, 255, 255, 0.13);
  clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
}

.hex {
  animation: hex-in 0.45s ease-out var(--delay) backwards;
  transition:
    background-color 0.2s ease,
    transform 0.2s ease;
}

.hex:hover {
  background: rgba(255, 255, 255, 0.24);
  transform: translateY(-4px);
}

.hex--logo,
.hex--logo:hover {
  background: #fff;
}

/* logo.jpeg has wide white margins around the mark */
.hex--logo img {
  width: 210px;
  max-width: none;
  flex-shrink: 0;
}

@keyframes hex-in {
  from {
    opacity: 0;
    transform: scale(0.8);
  }
}

@media (prefers-reduced-motion: reduce) {
  .hex {
    animation: none;
    transition: none;
  }
}

.form-side {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px 32px;
}

.form-box {
  width: 100%;
  max-width: 460px;
}

/* logo_text.jpeg has wide white margins: show only the mark and the name */
.brand-logo {
  width: 190px;
  height: 56px;
  overflow: hidden;
}

.brand-logo img {
  display: block;
  width: 273px;
  max-width: none;
  margin: -49px 0 0 -41px;
}

.heading {
  margin: 32px 0 6px;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--erp-text-primary);
}

.subheading {
  margin-bottom: 24px;
  font-size: 14px;
  color: var(--erp-text-secondary);
}

.field-label {
  display: block;
  margin-bottom: 6px;
  font-size: 14px;
  font-weight: 500;
  color: var(--erp-text-primary);
}

.field {
  display: flex;
  align-items: center;
  margin-bottom: 18px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
  background: #fff;
}

.field:focus-within {
  border-color: var(--erp-action);
  box-shadow: 0 0 0 2px var(--erp-primary-soft);
  background: #fff;
}

.field input {
  flex: 1;
  min-width: 0;
  padding: 12px 14px;
  border: 0;
  outline: 0;
  background: transparent;
  font-size: 14px;
  color: var(--erp-text-primary);
}

.eye {
  padding: 8px 12px;
  color: var(--erp-text-secondary);
}

.submit {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-top: 6px;
  padding: 13px;
  border-radius: var(--erp-radius-md);
  background: var(--erp-action);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
}

.submit:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}

.demo {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 20px;
  font-size: 12px;
  color: var(--erp-text-secondary);
}

.demo button {
  color: var(--erp-link);
  font-weight: 600;
}

@media (max-width: 900px) {
  .login {
    grid-template-columns: 1fr;
    max-width: 480px;
    min-height: 0;
  }

  .brand-side {
    display: none;
  }
}
</style>
