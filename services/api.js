import axios from "axios";
import { toast } from "sonner";
import {
  ACCESS_DENIED_MESSAGE,
  transformSalesInvoice,
  transformPurchaseInvoice,
  transformInventoryItem,
  transformProduct,
  formatSearchQuery,
  transformProductVariant,
  formatConfig,
} from "./utils";
import { withPeriod } from "./periods";

const DEBUG = false;

export const BASE_URL = DEBUG
  ? "http://localhost:8000/"
  : "https://backend.market-pro.pk/";


const apiClient = axios.create({
  baseURL: BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 30000,
});

// Every fetcher below swallows its errors and returns null, so an expired
// token would otherwise just render empty pages. AuthProvider registers a
// handler here that ends the session and sends the user back to login.
let onUnauthorized = null;

export const setUnauthorizedHandler = (handler) => {
  onUnauthorized = handler;
};

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error.config?.url || "";
    // A 401 from the login call is a wrong password, not a dead session.
    const isLoginAttempt = url.includes("auth/jwt/create");

    if (error.response?.status === 401 && !isLoginAttempt && onUnauthorized) {
      onUnauthorized();
    }

    // A module the user may not see answers 403, never 401 — 401 above ends
    // the session, so using it for a permissions problem would sign someone
    // out instead of telling them. One toast here means every caller reports
    // it identically without each one having to check the status.
    if (error.response?.status === 403) {
      toast.error(ACCESS_DENIED_MESSAGE);
    }

    return Promise.reject(error);
  }
);

export default class APIPackage {
  constructor(resource) {
    this.resource = resource;
  }

  getHeaders(token) {
    return {
      Authorization: token,
    };
  }

  async list(token, searchQuery = null) {
    try {
      const url = `/${this.resource}/${searchQuery ? searchQuery : ""}`;
      const res = await apiClient.get(url, {
        headers: this.getHeaders(token),
      });

      return res.status === 200 ? res.data : null;
    } catch (error) {
      console.log(`Error fetching ${this.resource} list:`, error);
      return null;
    }
  }

  async detail(token, id) {
    try {
      const res = await apiClient.get(`/${this.resource}/${id}/`, {
        headers: this.getHeaders(token),
      });

      return res.status === 200 ? res.data : null;
    } catch (error) {
      console.log(`Error fetching ${this.resource} detail:`, error);
      return null;
    }
  }

  async create(token, data) {
    try {
      const res = await apiClient.post(`/${this.resource}/`, data, {
        headers: this.getHeaders(token),
      });

      return res.status === 201;
    } catch (error) {
      console.log(`Error creating ${this.resource}:`, error);
      return false;
    }
  }

  async update(token, id, data) {
    try {
      const res = await apiClient.put(`/${this.resource}/${id}/`, data, {
        headers: this.getHeaders(token),
      });

      return res.status === 200;
    } catch (error) {
      console.log(`Error updating ${this.resource}:`, error);
      return false;
    }
  }

  async delete(token, id) {
    try {
      const res = await apiClient.delete(`/${this.resource}/${id}/`, {
        headers: this.getHeaders(token),
      });

      // 204 is DRF's default, but the viewsets that override destroy return
      // 200 with {"detail": "Success."} - the project's own response
      // convention. Accepting only 204 meant transactions, money accounts and
      // backlog entries really were deleted while the caller was told the
      // delete had failed, so the list never refreshed.
      return res.status === 204 || res.status === 200;
    } catch (error) {
      console.log(`Error deleting ${this.resource}:`, error);
      return false;
    }
  }

  async bulkDelete(token, ids, param = null) {
    try {
      const res = await apiClient.post(
        `/${this.resource}/bulk-delete/`,
        { [`${param ? param : this.resource.slice(0, -1)}_ids`]: ids },
        {
          headers: this.getHeaders(token),
        },
      );

      if (res.status !== 200) return false;

      // An endpoint that reports how many rows it removed lets us tell a real
      // delete from a selection that matched nothing — transactions used to
      // answer "Success" while silently skipping every row it refused.
      // Endpoints that report no count are unaffected.
      if (typeof res.data?.deleted === "number") return res.data.deleted > 0;
      return true;
    } catch (error) {
      console.log(`Error bulk deleting ${this.resource}:`, error);
      return false;
    }
  }
}

export const patchResource = async (token, endpoint, data) => {
  try {
    const res = await apiClient.patch(endpoint, data, {
      headers: {
        Authorization: token,
      },
    });
    if (res.status === 200) {
      return true;
    }
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const locationsAPIPackage = new APIPackage("locations");
export const expensesAPIPackage = new APIPackage("expenses");
export const projectsAPIPackage = new APIPackage("projects");
export const purchaseQuotationsAPIPackage = new APIPackage("purchase-quotations");

export const getUnitsList = async (token) => {
  try {
    const res = await apiClient.get("/units/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status === 200) {
      return res.data;
    }

    console.log("There was an error fetching the unit list.");
    return [];
  } catch (error) {
    console.log("There was an error fetching the unit list: ", error);
    return [];
  }
};

export const getCitiesList = async (token) => {
  try {
    const res = await apiClient.get("/cities/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status === 200) {
      return res.data;
    }

    console.log("There was an error fetching cities.");
    return [];
  } catch (error) {
    console.log("There was an error fetching cities: ", error);
    return [];
  }
};

export const getLocationsList = async (token) => {
  try {
    const res = await apiClient.get("/locations/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status === 200) {
      return res.data;
    }

    console.log("There was an error fetching the locations list.");
    return [];
  } catch (error) {
    console.log("There was an error fetching the locations list: ", error);
    return [];
  }
};

export const login = async (creds) => {
  try {
    const res = await apiClient.post("/auth/jwt/create/", creds);
    if (res.status === 200) {
      return `JWT ${res.data.access}`;
    }

    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

/**
 * Asks the backend to email a reset link.
 *
 * PASSWORD_RESET_SHOW_EMAIL_NOT_FOUND is on, so djoser answers 400 for an
 * address it does not know. That is passed back rather than swallowed, so a
 * mistyped email is told it was mistyped instead of being left waiting for
 * an email that will never arrive.
 */
export const requestPasswordReset = async (email) => {
  try {
    const res = await apiClient.post("/auth/users/reset_password/", { email });
    return { success: res.status === 204 || res.status === 200 };
  } catch (error) {
    console.log(error);
    const data = error.response?.data;
    return {
      success: false,
      notFound: data?.email?.[0]?.code === "email_not_found" ||
        /does not exist/i.test(data?.email?.[0] || ""),
    };
  }
};

/**
 * Completes the reset. Returns true, or the field errors djoser sent back so
 * the screen can show why the password was rejected.
 */
export const confirmPasswordReset = async (uid, token, password) => {
  try {
    const res = await apiClient.post("/auth/users/reset_password_confirm/", {
      uid,
      token,
      new_password: password,
      re_new_password: password,
    });
    return { success: res.status === 204 || res.status === 200 };
  } catch (error) {
    console.log(error);
    return { success: false, errors: error.response?.data || null };
  }
};

export const register = async (data) => {
  try {
    const res = await apiClient.post("/auth/users/", data);
    if (res.status === 200 || res.status == 201) {
      return true;
    }
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const getActiveBusiness = async (token) => {
  try {
    const res = await apiClient.get("/business/", {
      headers: {
        Authorization: token,
      },
    })
    
    if (res.status === 200) {
      const active_business = res.data.filter((item) => item.is_active);
      if (active_business.length > 0) {
        return active_business[0]
      }

      return null;
    }
    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const getUserInfo = async (token) => {
  try {
    const res = await apiClient.get("/auth/users/me/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status === 200) {
      return res.data;
    }
    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

// Supplier Endpoints

export const suppliersAPIPackage = new APIPackage("suppliers");

// Product Endpoints

export const productsAPIPackage = new APIPackage("products");

export const getProductsList = async (
  token,
  searchQuery = null,
  is_formatted = false,
) => {
  try {
    const res = await apiClient.get(
      `/products/${searchQuery ? searchQuery : ""}`,
      {
        headers: {
          Authorization: token,
        },
      },
    );

    if (res.status === 200) {
      if (is_formatted) {
        return res.data.map(transformProduct);
      }
      return res.data;
    }

    console.log("There was an error fetching the product list.");
    return [];
  } catch (error) {
    console.log("There was an error fetching the product list: ", error);
    return [];
  }
};

// includeOutOfStock: every active product, in stock or not (0 on hand), so a
// sale can show what has run out instead of leaving it looking missing.
export const getAvailableProductsList = async (token, businessId, includeOutOfStock = false) => {
  try {
    const res = await apiClient.get(
      `/inventory/${businessId}/items/get_available_items/${includeOutOfStock ? "?include_out_of_stock=1" : ""}`,
      {
        headers: {
          Authorization: token,
        },
      },
    );

    if (res.status === 200) {
      console.log(res.data);
      return res.data;
    }

    console.log("There was an error fetching the product list.");
    return [];
  } catch (error) {
    console.log("There was an error fetching the product list: ", error);
    return [];
  }
};

export const getProductVariantTypesList = async (token) => {
  try {
    const res = await apiClient.get(`/product-variant-types/`, {
      headers: {
        Authorization: token,
      },
    });

    if (res.status === 200) {
      return res.data;
    }

    console.log("There was an error fetching the product variants list.");
    return [];
  } catch (error) {
    console.log(
      "There was an error fetching the product variants list: ",
      error,
    );
    return [];
  }
};

export const getProductDetail = async (token, productId) => {
  try {
    const res = await apiClient.get(`/products/${productId}/`, {
      headers: {
        Authorization: token,
      },
    });
    if (res.status === 200) {
      return res.data;
    }
    console.log("There was an error fetching customer details.");
    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const postProduct = async (token, productData) => {
  try {
    const res = await apiClient.post("/products/", productData, {
      headers: {
        Authorization: token,
      },
    });

    if (res.status === 201) {
      return true;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log("There was an error creating the product: ", error);
    return false;
  }
};

export const updateProduct = async (token, productId, productData) => {
  try {
    const res = await apiClient.put(`/products/${productId}/`, productData, {
      headers: {
        Authorization: token,
      },
    });
    if (res.status === 200) {
      return true;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const deleteProduct = async (token, productId) => {
  try {
    const res = await apiClient.delete(`/products/${productId}/`, {
      headers: {
        Authorization: token,
      },
    });

    if (res.status === 204) {
      return true;
    }

    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log("There was an error deleting the product: ", error);
    return false;
  }
};

export const bulkDeleteProducts = async (token, productIds) => {
  try {
    const res = await apiClient.post(
      "/products/bulk-delete/",
      { product_ids: productIds },
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return true;
    }

    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log("There was an error deleting products: ", error);
    return false;
  }
};

/**
 * @param searchQuery optional query string, e.g. "?has_inventory_item=false"
 *   for variants that are not stocked yet. Defaults to the full list, so the
 *   existing callers are unaffected.
 */
export const getProductVariantsList = async (token, searchQuery = null) => {
  try {
    const res = await apiClient.get(
      `/product-variants/${searchQuery ? searchQuery : ""}`,
      {
        headers: {
          Authorization: token,
        },
      },
    );

    if (res.status === 200) {
      return res.data.map(transformProductVariant);
    }

    console.log("There was an error fetching the product list.");
    return [];
  } catch (error) {
    console.log("There was an error fetching the product list: ", error);
    return [];
  }
};

/**
 * The business's extra fields (made in Django admin), for the product form's
 * "Asked on invoices" section. [] when there are none or the call fails: the
 * section then simply does not show.
 */
export const getProductFields = async (token) => {
  try {
    const res = await apiClient.get("/product-fields/", {
      headers: {
        Authorization: token,
      },
    });
    if (res.status === 200) {
      return res.data;
    }
    return [];
  } catch (error) {
    console.log("There was an error fetching the product fields: ", error);
    return [];
  }
};

export const postProductAndVariants = async (token, productData) => {
  try {
    const res = await apiClient.post(
      "/products/create-with-variants/",
      productData,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 201) {
      return true;
    }
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const updateProductAndVariants = async (
  token,
  productId,
  productData,
) => {
  try {
    const res = await apiClient.post(
      `/products/${productId}/update-with-variants/`,
      productData,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 201) {
      return true;
    }
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

// Customers Endpoints

export const postCustomer = async (token, customerData) => {
  try {
    const res = await apiClient.post("/customers/", customerData, {
      headers: {
        Authorization: token,
      },
    });

    if (res.status === 201) {
      return true;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log("There was an error creating the customer: ", error);
    return false;
  }
};

export const getCustomersList = async (token, searchQuery = null) => {
  try {
    const res = await apiClient.get(
      `/customers/${searchQuery ? searchQuery : ""}`,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return res.data;
    }
    console.log("There was an error fetching customers.");
  } catch (error) {
    console.log(error);
  }
};

export const getCustomerDetail = async (token, customerId) => {
  try {
    const res = await apiClient.get(`/customers/${customerId}/`, {
      headers: {
        Authorization: token,
      },
    });
    if (res.status === 200) {
      return res.data;
    }
    console.log("There was an error fetching customer details.");
    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const updateCustomer = async (token, customerId, customerData) => {
  try {
    const res = await apiClient.put(`/customers/${customerId}/`, customerData, {
      headers: {
        Authorization: token,
      },
    });
    if (res.status === 200) {
      return true;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const deleteCustomer = async (token, customerId) => {
  try {
    const res = await apiClient.delete(`/customers/${customerId}/`, {
      headers: {
        Authorization: token,
      },
    });

    if (res.status === 204) {
      return true;
    }

    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log("There was an error deleting the customer: ", error);
    return false;
  }
};

export const bulkDeleteCustomers = async (token, customerIds) => {
  try {
    const res = await apiClient.post(
      "/customers/bulk-delete/",
      { customer_ids: customerIds },
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return true;
    }

    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log("There was an error deleting customers: ", error);
    return false;
  }
};

// Sales Invoice Endpoints

export const getSalesInvoiceList = async (token, searchQuery = null) => {
  try {
    const res = await apiClient.get(
      `/sales-invoices/${searchQuery ? searchQuery : ""}`,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return res.data.map(transformSalesInvoice);
    }
    console.log("There was an error fetching sales invoices.");
  } catch (error) {
    console.log(error);
  }
};

export const getSalesInvoiceDetail = async (token, invoiceId) => {
  try {
    const res = await apiClient.get(`/sales-invoices/${invoiceId}/`, {
      headers: {
        Authorization: token,
      },
    });
    if (res.status === 200) {
      return res.data;
    }
    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const postSalesInvoice = async (token, invoiceData) => {
  try {
    const res = await apiClient.post("/sales-invoices/", invoiceData, {
      headers: {
        Authorization: token,
      },
    });

    if (res.status === 201) {
      return true;
    }

    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const postSalesInvoiceItem = async (token, invoiceId, itemData) => {
  try {
    const res = await apiClient.post(
      `/sales-invoices/${invoiceId}/items/`,
      itemData,
      {
        headers: {
          Authorization: token,
        },
      },
    );

    if (res.status === 201) {
      return true;
    }

    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const postSalesInvoiceAndItems = async (token, invoiceData) => {
  try {
    const res = await apiClient.post(
      "/sales-invoices/create-with-items/",
      invoiceData,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    // The created invoice rather than `true`: still truthy for the callers
    // that only test it, and it carries the id a create screen needs to attach
    // the images and payments held on screen until now.
    if (res.status === 201) {
      return res.data;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const deleteSalesInvoice = async (token, invoiceId) => {
  try {
    const res = await apiClient.delete(`/sales-invoices/${invoiceId}/`, {
      headers: {
        Authorization: token,
      },
    });

    if (res.status === 204) {
      return true;
    }

    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const updateSalesInvoiceAndItems = async (
  token,
  invoiceId,
  invoiceData,
) => {
  try {
    const res = await apiClient.post(
      `/sales-invoices/${invoiceId}/update-with-items/`,
      invoiceData,
      {
        headers: {
          Authorization: token,
        },
      },
    );

    if (res.status === 200) {
      return true;
    }

    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    // A refused edit says why - an invoice dated after its payments
    // (K10), a bad extra charge - before the page's own failure toast.
    if (error?.response?.status === 400) {
      const reason = firstFieldError(error, null);
      if (reason) toast.error(reason);
    }
    return false;
  }
};

// Cancelling is the one status transition a person makes - every other value
// is derived from the invoice's lines and what is still owed - so it is an
// action rather than a field on the form. The backend returns the goods to
// stock on cancel and takes them out again on uncancel.
export const cancelSalesInvoice = async (token, invoiceId) => {
  try {
    const res = await apiClient.post(
      `/sales-invoices/${invoiceId}/cancel/`,
      {},
      {
        headers: {
          Authorization: token,
        },
      },
    );

    if (res.status === 200) {
      return true;
    }

    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const uncancelSalesInvoice = async (token, invoiceId) => {
  try {
    const res = await apiClient.post(
      `/sales-invoices/${invoiceId}/uncancel/`,
      {},
      {
        headers: {
          Authorization: token,
        },
      },
    );

    if (res.status === 200) {
      return true;
    }

    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const deleteProjectSalesInvoice = async (token, projectId, projectSalesInvoiceId) => {
  try {
    const res = await apiClient.delete(`/projects/${projectId}/sales-invoices/${projectSalesInvoiceId}/`, {
      headers: {
        Authorization: token,
      },
    });

    if (res.status === 204) {
      return true;
    }

    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const deleteProjectPurchaseInvoice = async (token, projectId, projectPurchaseInvoiceId) => {
  try {
    const res = await apiClient.delete(`/projects/${projectId}/purchase-invoices/${projectPurchaseInvoiceId}/`, {
      headers: {
        Authorization: token,
      },
    });

    if (res.status === 204) {
      return true;
    }

    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const bulkDeleteSalesInvoice = async (token, invoiceIds) => {
  try {
    const res = await apiClient.post(
      "/sales-invoices/bulk-delete/",
      { invoice_ids: invoiceIds },
      {
        headers: {
          Authorization: token,
        },
      },
    );

    if (res.status === 200) {
      return true;
    }

    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

/**
 * The Return Item popup on an invoice line (fix plan 6.3): { quantity,
 * return_date, reason, is_damaged }. Returns { ok, error }, so a refused
 * return says why - "At most 2 of this line can still be returned".
 */
export const returnSalesInvoiceItem = async (token, invoiceId, itemId, data) => {
  try {
    const res = await apiClient.post(
      `sales-invoices/${invoiceId}/items/${itemId}/return/`,
      data,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    return res.status === 200
      ? { ok: true, error: null }
      : { ok: false, error: "There was an error returning the item. Try again." };
  } catch (error) {
    console.log("error returning item: ", error);
    return {
      ok: false,
      error: firstFieldError(error, "There was an error returning the item. Try again."),
    };
  }
};

// Purchase Invoice Endpoints

export const getPurchaseInvoiceList = async (token, searchQuery = null) => {
  try {
    const res = await apiClient.get(
      `/purchase-invoices/${searchQuery ? searchQuery : ""}`,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      console.log(res.data);
      return res.data.map(transformPurchaseInvoice);
    }
    console.log("There was an error fetching purchase invoices.");
  } catch (error) {
    console.log(error);
  }
};

export const getPurchaseInvoiceDetail = async (token, invoiceId) => {
  try {
    const res = await apiClient.get(`/purchase-invoices/${invoiceId}/`, {
      headers: {
        Authorization: token,
      },
    });
    if (res.status === 200) {
      return res.data;
    }
    console.log("There was an error fetching purchase invoice details.");
    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const postPurchaseInvoiceAndItems = async (token, invoiceData) => {
  try {
    const res = await apiClient.post(
      "/purchase-invoices/create-with-items/",
      invoiceData,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    // The created invoice rather than `true`: still truthy for the callers
    // that only test it, and it carries the id a create screen needs to attach
    // the images and payments held on screen until now.
    if (res.status === 201) {
      return res.data;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const updatePurchaseInvoiceAndItems = async (
  token,
  invoiceId,
  invoiceData,
) => {
  try {
    const res = await apiClient.post(
      `/purchase-invoices/${invoiceId}/update-with-items/`,
      invoiceData,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return res.data;
    }
    console.log(res.data.detail);
    return null;
  } catch (error) {
    console.log(error);
    // A refused edit says why - an invoice dated after its payments
    // (K10), a bad extra charge - before the page's own failure toast.
    if (error?.response?.status === 400) {
      const reason = firstFieldError(error, null);
      if (reason) toast.error(reason);
    }
    return null;
  }
};

export const deletePurchaseInvoice = async (token, invoiceId) => {
  try {
    const res = await apiClient.delete(`/purchase-invoices/${invoiceId}/`, {
      headers: {
        Authorization: token,
      },
    });
    if (res.status === 204) {
      return true;
    }

    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const bulkDeletePurchaseInvoice = async (token, invoiceIds) => {
  try {
    const res = await apiClient.post(
      "/purchase-invoices/bulk-delete/",
      { invoice_ids: invoiceIds },
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return true;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

// Inventory Item Endpoints

export const getInventoryItemList = async (
  token,
  businessId,
  searchQuery = null,
) => {
  try {
    const res = await apiClient.get(
      `/inventory/${businessId}/items/${searchQuery ? searchQuery : ""}`,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return res.data.map(transformInventoryItem);
    }
    console.log("Error fetching the inventory items.");
    return null;
  } catch (error) {
    console.log("Error fetching the inventory items: ", error);
    return null;
  }
};

export const getInventoryItemDetail = async (token, businessId, itemId) => {
  try {
    const res = await apiClient.get(
      `/inventory/${businessId}/items/${itemId}/`,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return res.data;
    }
    console.log("Error fetching the inventory item details.");
    return null;
  } catch (error) {
    console.log("Error fetching the inventory item details: ", error);
    return null;
  }
};

/**
 * What has already moved this stock and is dated after `date` (YYYY-MM-DD):
 * { date, sold, received, returned, net } or null. A preview of what a
 * back-dated count takes in; the save recomputes it.
 */
export const getInventoryMovementsAfter = async (token, businessId, itemId, date) => {
  try {
    const res = await apiClient.get(
      `/inventory/${businessId}/items/${itemId}/movements-after/`,
      {
        headers: {
          Authorization: token,
        },
        params: { date },
      },
    );
    if (res.status === 200) {
      return res.data;
    }
    console.log("Error fetching stock movements.");
    return null;
  } catch (error) {
    console.log("Error fetching stock movements: ", error);
    return null;
  }
};

// A stock row's cost history, newest first (fix plan 5.4). Accounting data:
// a 403 without accounting access. { count, average_cost, results } or null.
// Every row at once (owner, 24 Dec 2026): no offset or limit sent.
export const getInventoryCostHistory = async (token, businessId, itemId) => {
  try {
    const res = await apiClient.get(
      `/inventory/${businessId}/items/${itemId}/cost-history/`,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return res.data;
    }
    console.log("Error fetching the cost history.");
    return null;
  } catch (error) {
    console.log("Error fetching the cost history: ", error);
    return null;
  }
};

export const postInventoryItem = async (token, businessId, itemData) => {
  try {
    const res = await apiClient.post(
      `/inventory/${businessId}/items/`,
      itemData,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 201) {
      return true;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const updateInventoryItem = async (
  token,
  businessId,
  itemId,
  itemData,
) => {
  try {
    const res = await apiClient.put(
      `/inventory/${businessId}/items/${itemId}/`,
      itemData,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return true;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const deleteInventoryItem = async (token, businessId, itemId) => {
  try {
    const res = await apiClient.delete(
      `/inventory/${businessId}/items/${itemId}/`,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 204) {
      return true;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const bulkDeleteInventoryItems = async (token, businessId, itemIds) => {
  try {
    const res = await apiClient.post(
      `/inventory/${businessId}/items/bulk-delete/`,
      { item_ids: itemIds },
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return true;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

// Returned Items Endpoints

export const returnedItemsAPIPackage = new APIPackage("returned-items");

// A return's own calls answer { ok, data, error }: the server says why it
// refused one (a quantity over the cap, a date before the invoice, a field
// that can no longer change), and the screens show that.
const returnedItemCall = async (method, url, token, data, fallback) => {
  try {
    const res = await apiClient.request({
      method, url, data, headers: { Authorization: token },
    });
    return { ok: true, data: res.data, error: null };
  } catch (error) {
    console.log(`Error calling ${url}:`, error);
    return { ok: false, data: null, error: firstFieldError(error, fallback) };
  }
};

/**
 * The Create form on the Returned Items page (fix plan 6.3): one product, with
 * or without an invoice line or a customer. { invoice_item?, product?,
 * customer?, quantity, return_date, unit_price?, reason, is_damaged,
 * cash_back, account? }.
 */
export const createReturnedItem = (token, data) =>
  returnedItemCall("post", "/returned-items/", token, data, "Failed to save the return.");

export const updateReturnedItem = (token, id, data) =>
  returnedItemCall("patch", `/returned-items/${id}/`, token, data, "Failed to update the return.");

export const returnReturnedItemToSalesInvoice = (token, itemId) =>
  returnedItemCall("post", `/returned-items/${itemId}/sales-invoice-return/`, token, null,
    "Failed to add back item.");

export const returnReturnedItemToInventory = (token, itemId) =>
  returnedItemCall("post", `/returned-items/${itemId}/inventory-return/`, token, null,
    "Failed to restock item.");

// Deleting sales invoices, purchase invoices or returns moves their stock back
// (plans/stock-count-fixes.md Phase B). The preview gives the warning's
// figures: { records, items, returns, restocked, taken_out, below_zero:
// [{ product, takes_out, in_stock, taken_out, left }] }: items without
// enough in stock, taken out down to 0 with `left` recorded as a stock
// adjustment (no delete is refused). `keepStock` is the "Do not restock" /
// "Do not take out of stock" box. Each returns { ok, data, error }.
const STOCK_DELETES = {
  sales: { path: "/sales-invoices", key: "invoice_ids" },
  purchases: { path: "/purchase-invoices", key: "invoice_ids" },
  returns: { path: "/returned-items", key: "returned_item_ids" },
};

export const getStockDeletePreview = (token, kind, ids) =>
  returnedItemCall("post", `${STOCK_DELETES[kind].path}/delete-preview/`, token,
    { [STOCK_DELETES[kind].key]: ids }, "Failed to work out what the delete moves.");

export const deleteWithStock = (token, kind, ids, keepStock) =>
  returnedItemCall("post", `${STOCK_DELETES[kind].path}/bulk-delete/`, token,
    { [STOCK_DELETES[kind].key]: ids, keep_stock: keepStock }, "Failed to delete.");

// Stock transfers and location stock (plans/location-stock.md). Each returns
// { ok, data, error }: when the backend refuses ("Store holds 4, so 5 cannot
// be moved from it."), that reason is what the user needs to see.
export const stockTransfersAPIPackage = new APIPackage("stock-transfers");

export const createStockTransfer = (token, data) =>
  returnedItemCall("post", "/stock-transfers/", token, data, "Failed to save the transfer.");

export const deleteStockTransfers = (token, ids) =>
  ids.length === 1
    ? returnedItemCall("delete", `/stock-transfers/${ids[0]}/`, token, null, "Failed to delete the transfer.")
    : returnedItemCall("post", "/stock-transfers/bulk-delete/", token, { transfer_ids: ids },
      "Failed to delete the transfers.");

/** What each stock row holds at one location: { location, is_default, results: [{ inventory_item, product, quantity }] }. */
export const getLocationHoldings = (token, locationId) =>
  returnedItemCall("get", `/stock-transfers/holdings/?location=${locationId}`, token, null,
    "Failed to fetch what the location holds.");

/** What deleting a location removes from stock: { name, is_default, items, variants, units, value, transfers }. */
export const getLocationDeletePreview = (token, id) =>
  returnedItemCall("get", `/locations/${id}/delete-preview/`, token, null,
    "Failed to fetch what the location holds.");

// Count history of a stock row (plans/stock-count-fixes.md 6.4). Each returns
// { ok, data, error }; a refused delete ("Store holds 1, so ...") is the error.

/**
 * The counts at one location, newest first: { results: [{ id, counted_at,
 * time, counted, by, saved_on, is_latest }] }. No location: the default's.
 */
export const getInventoryCounts = (token, businessId, itemId, locationId = null) =>
  returnedItemCall("get",
    `/inventory/${businessId}/items/${itemId}/counts/${locationId ? `?location=${locationId}` : ""}`,
    token, null, "Failed to fetch the stock counts.");

/**
 * What deleting one count does, nothing changed: { is_latest, location,
 * stock_before, stock_after, sales_lines, purchase_lines, counted_at,
 * counted, held_from }.
 */
export const getCountDeletePreview = (token, businessId, itemId, entryId) =>
  returnedItemCall("post", `/inventory/${businessId}/items/${itemId}/counts/${entryId}/delete-preview/`,
    token, null, "Failed to work out what the delete changes.");

/** Needs Inventory edit permission. */
export const deleteInventoryCount = (token, businessId, itemId, entryId) =>
  returnedItemCall("delete", `/inventory/${businessId}/items/${itemId}/counts/${entryId}/`,
    token, null, "Failed to delete the count.");

/** When the location holds stock, `confirmName` must be its name (as when deleting a person). */
export const deleteLocation = (token, id, confirmName = null) =>
  returnedItemCall("delete", `/locations/${id}/`, token, confirmName ? { confirm_name: confirmName } : null,
    "Failed to delete the location.");

export const bulkDeleteLocations = (token, ids) =>
  returnedItemCall("post", "/locations/bulk-delete/", token, { location_ids: ids },
    "Failed to delete the locations.");

export const makeDefaultLocation = (token, id) =>
  returnedItemCall("post", `/locations/${id}/make-default/`, token, null,
    "Failed to make this the default location.");

// Purchase Quotations Endpoints

export const postPurchaseQuotationAndItems = async (token, quotationData) => {
  try {
    const res = await apiClient.post(
      "/purchase-quotations/create-with-items/",
      quotationData,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 201) {
      return true;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const updatePurchaseQuotationAndItems = async (
  token,
  quotationId,
  quotationData,
) => {
  try {
    const res = await apiClient.post(
      `/purchase-quotations/${quotationId}/update-with-items/`,
      quotationData,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return res.data;
    }
    console.log(res.data.detail);
    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const ToggleQuotationItemFulfillment = async (
  token,
  quotationId,
  itemId,
) => {
  try {
    const res = await apiClient.get(
      `/purchase-quotations/${quotationId}/items/${itemId}/toggle-fulfillment/`,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return true;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const DeleteQuotationItem = async (token, quotationId, itemId) => {
  try {
    const res = await apiClient.delete(
      `/purchase-quotations/${quotationId}/items/${itemId}/`,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 204) {
      return true;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

// Projects Endpoints

export const createCompleteProject = async (token, data) => {
  try {
    const res = await apiClient.post("projects/complete-creation/", data, {
      headers: {
        Authorization: token,
      },
    });

    if (res.status === 201) {
      return true;
    }

    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const CreateTask = async (token, projectId, data) => {
  try {
    const res = await apiClient.post(
      `/projects/${projectId}/tasks/`,
      data,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 201) {
      return true;
    }
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const UpdateTask = async (token, projectId, taskId, data) => {
  try {
    const res = await apiClient.put(
      `/projects/${projectId}/tasks/${taskId}/`,
      data,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return true;
    }
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const GetTaskDetail = async (token, projectId, taskId) => {
  try {
    const res = await apiClient.get(
      `/projects/${projectId}/tasks/${taskId}/`,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return res.data;
    }
    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const ToggleProjectTaskCompletion = async (token, projectId, taskId) => {
  try {
    const res = await apiClient.get(
      `/projects/${projectId}/tasks/${taskId}/toggle-completion/`,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 200) {
      return true;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const DeleteTask = async (token, projectId, taskId) => {
  try {
    const res = await apiClient.delete(
      `/projects/${projectId}/tasks/${taskId}/`,
      {
        headers: {
          Authorization: token,
        },
      },
    );
    if (res.status === 204) {
      return true;
    }
    console.log(res.data.detail);
    return false;
  } catch (error) {
    console.log(error);
    return false;
  }
}


// General Endpoints

// The header's search: { query, groups: [{ type, label, total, hits, breakdown? }] },
// only the groups that matched and only the types this user may see.
// Null on failure, so the box can say so rather than claim "no results".
export const globalSearch = async (token, query) => {
  try {
    const res = await apiClient.get("global-search/", {
      params: { q: query },
      headers: {
        Authorization: token,
      },
    });
    if (res.status == 200) {
      return res.data;
    }
    return null;
  } catch (error) {
    console.log("error performing search", error);
    return null;
  }
};

// INVENTORY METRICS

export const getTotalInventoryValue = async (token) => {
  try {
    const res = await apiClient.get("inventory-kpis/total-inventory-value/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.total_inventory_value;
    }

    return null;
  } catch (error) {
    console.log(error);
    // null, not [], which every card read as a figure and showed as PKR 0.
    return null;
  }
};

export const getTotalInventoryValueWithProfit = async (token) => {
  try {
    const res = await apiClient.get(
      "inventory-kpis/total-inventory-value-with-profit/",
      {
        headers: {
          Authorization: token,
        },
      }
    );

    if (res.status == 200) {
      return res.data.total_inventory_value_with_profit;
    }

    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const getTotalItemsNotInInventory = async (token) => {
  try {
    const res = await apiClient.get(
      "inventory-kpis/total-items-not-in-inventory/",
      {
        headers: {
          Authorization: token,
        },
      }
    );

    if (res.status == 200) {
      return res.data.items_not_in_inventory;
    }

    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const getTotalRestocksReq = async (token) => {
  try {
    const res = await apiClient.get("inventory-kpis/total-restocks-required/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.restocks_req;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

// SUPPLIER METRICS

export const getTotalSuppliers = async (token) => {
  try {
    const res = await apiClient.get("supplier-kpis/total-suppliers/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.total_suppliers;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

// CUSTOMER METRICS

export const getTotalCustomers = async (token) => {
  try {
    const res = await apiClient.get("customer-kpis/total-customers/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.total_customers;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

// PRODUCT METRICS

export const getTotalProducts = async (token) => {
  try {
    const res = await apiClient.get("product-kpis/total-products/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.total_products;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

// LOCATION METRICS

export const getTotalLocations = async (token) => {
  try {
    const res = await apiClient.get("location-kpis/total-locations/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.total_locations;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

//SALES METRICS

export const getTotalSalesDaily = async (token) => {
  try {
    const res = await apiClient.get("sales-kpis/daily-total-sales/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.total_daily_sales;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const getTotalItemsSoldDaily = async (token) => {
  try {
    const res = await apiClient.get("sales-kpis/daily-total-items/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.total_items;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const getTotalSalesInvoicesDaily = async (token) => {
  try {
    const res = await apiClient.get("sales-kpis/daily-total-sales-invoices/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.total_invoices;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const getRecentSales = async (token) => {
  try {
    const res = await apiClient.get("sales-kpis/recent-sales/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.recent_sales;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const getMonthlySalesTrend = async (token) => {
  try {
    const res = await apiClient.get("sales-kpis/monthly-sales-trend/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.monthly_sales_trend;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const getAvgOrderValue = async (token) => {
  try {
    const res = await apiClient.get("sales-kpis/average-order-value/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.avg_order_value;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

// PURCHASES METRICS
export const getTotalPurchases = async (token) => {
  try {
    const res = await apiClient.get("purchases-kpis/total-purchases/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.total_purchases;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const getTotalPurchasesMonthly = async (token) => {
  try {
    const res = await apiClient.get("purchases-kpis/monthly-total-purchases/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.total_purchases;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const getTotalPendingPurchaseInvoices = async (token) => {
  try {
    const res = await apiClient.get("purchases-kpis/total-pending-invoices/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.total_invoices;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const getTotalPurchaseInvoicesMonthly = async (token) => {
  try {
    const res = await apiClient.get(
      "purchases-kpis/monthly-total-purchase-invoices/",
      {
        headers: {
          Authorization: token,
        },
      },
    );

    if (res.status == 200) {
      return res.data.total_invoices;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const getTotalPendingPayment = async (token) => {
  try {
    const res = await apiClient.get("purchases-kpis/total-pending-payment/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.total_payment;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const getInvoiceWhatsAppMessage = async (token, invoiceId) => {
  try {
    const res = await apiClient.get(
      `sales-invoices/${invoiceId}/whatsapp-message/`,
      {
        headers: {
          Authorization: token,
        },
      },
    );

    if (res.status === 200) {
      return res.data;
    }
    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const getInvoicePDFData = async (token, invoiceId) => {
  try {
    const res = await apiClient.get(
      `sales-invoices/${invoiceId}/print-invoice/`,
      {
        headers: {
          Authorization: token,
        },
      },
    );

    if (res.status == 200) {
      return res.data;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

// RETURNED ITEMS METRICS

export const getTotalReturnedItems = async (token) => {
  try {
    const res = await apiClient.get(
      "returned-items-kpis/total-returned-items/",
      {
        headers: {
          Authorization: token,
        },
      },
    );

    if (res.status == 200) {
      return res.data.total_returned_items;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

// SUPPLIER METRICS

// EXPENSES METRICS

export const getTotalExpensesMonthly = async (token) => {
  try {
    const res = await apiClient.get("expenses-kpis/monthly-total-expenses/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.monthly_total_expenses;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const getTotalExpenseAmountMonthly = async (token) => {
  try {
    const res = await apiClient.get(
      "expenses-kpis/monthly-total-expense-amount/",
      {
        headers: {
          Authorization: token,
        },
      },
    );

    if (res.status == 200) {
      return res.data.monthly_total_expense_amount;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const getMonthlyExpensesTrend = async (token) => {
  try {
    const res = await apiClient.get("expenses-kpis/monthly-expenses-trend/", {
      headers: {
        Authorization: token,
      },
    });

    if (res.status == 200) {
      return res.data.monthly_expenses_trend;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};


// ---------------------------------------------------------------------------
// RBAC — Access Config
// ---------------------------------------------------------------------------

export const getAccessConfig = async (token, businessId) => {
  try {
    const res = await apiClient.get(`auth/access-config/?business_id=${businessId}`, {
      headers: { Authorization: token },
    });
    if (res.status === 200) return res.data;
    return null;
  } catch (error) {
    console.log("Error fetching access config:", error);
    return null;
  }
};

export const getBusinessConfig = async (token, businessId) => {
  try {
    const res = await apiClient.get(`business/${businessId}/config/`, {
      headers: { Authorization: token },
    });
    if (res.status === 200) return res.data;
    return null;
  } catch (error) {
    console.log("Error fetching business config:", error);
    return null;
  }
};


// ---------------------------------------------------------------------------
// RBAC — Employee Management (admin only)
// ---------------------------------------------------------------------------

export const getEmployeesList = async (token, businessId) => {
  try {
    const res = await apiClient.get(`business/${businessId}/employees/`, {
      headers: { Authorization: token },
    });
    if (res.status === 200) return res.data;
    return null;
  } catch (error) {
    console.log("Error fetching employees:", error);
    return null;
  }
};

export const createEmployee = async (token, businessId, data) => {
  console.log('createEmployee running...')
  try {
    const res = await apiClient.post(`business/${businessId}/employees/create-with-user/`, data, {
      headers: { Authorization: token },
    });

    console.log(res)

    if (res.status === 201) return true;
    return false;
  } catch (error) {
    console.log("Error creating employee:", error);
    return false;
  }
};

export const updateEmployee = async (token, businessId, employeeId, data) => {
  try {
    console.log(data)
    const res = await apiClient.put(`business/${businessId}/employees/${employeeId}/`, data, {
      headers: { Authorization: token },
    });
    if (res.status === 200) return true;
    return false;
  } catch (error) {
    console.log("Error updating employee:", error);
    return false;
  }
};

export const deleteEmployee = async (token, businessId, employeeId) => {
  try {
    const res = await apiClient.delete(`business/${businessId}/employees/${employeeId}/`, {
      headers: { Authorization: token },
    });
    if (res.status === 204) return true;
    return false;
  } catch (error) {
    console.log("Error deleting employee:", error);
    return false;
  }
};

/**
 * The invoice resource a payment call goes to: true for a sales invoice,
 * false for a purchase invoice, or the resource itself - such as
 * "service-purchase-invoices" - for any other invoice with payments.
 */
export const invoiceResource = (kind) =>
  typeof kind === "string" ? kind : kind ? "sales-invoices" : "purchase-invoices";

/**
 * What the khaata settles onto one invoice, and the totals the payments dialog
 * works from: paid (own payments + khaata), still owed, the room one more
 * payment may take, and the khaata lines (credit notes, on-account money).
 * Returns null on failure.
 */
export const getInvoiceSettlement = async (token, invoiceId, is_sales_payment) => {
  try {
    const res = await apiClient.get(
      `${invoiceResource(is_sales_payment)}/${invoiceId}/settlement/`,
      { headers: { Authorization: token } },
    );
    return res.status === 200 ? res.data : null;
  } catch (error) {
    console.log("Error fetching invoice settlement:", error);
    return null;
  }
};

export const getPaymentsList = async (token, invoiceId, is_sales_payment) => {
  try {
    const res = await apiClient.get(`${invoiceResource(is_sales_payment)}/${invoiceId}/payments/`, {
      headers: { Authorization: token },
    })

    if (res.status !== 200){
      console.log("Error fetching payments")
      return false
    }

    return res.data
  } catch (error) {
    console.log("Error fetching payments")
    return false;
  }
}

// The request body for one payment. A plain object, or FormData when a photo
// of the slip or cheque comes with it - a file only travels as multipart. Used
// by the payments dialog and by attachStagedToInvoice, so a payment recorded
// straight away and one held until its invoice exists are sent identically.
export const paymentRequestBody = (fields, imageFile) => {
  if (!imageFile) return fields;
  const body = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      body.append(key, value);
    }
  });
  body.append("image", imageFile);
  return body;
};

// Sends what a create screen held on screen while the invoice did not exist:
// its payments, then its images, all against the new invoice's id.
//
// One at a time, not in parallel: the server checks each payment against what
// is still owed, and that figure depends on the payments before it.
//
// Never throws. The invoice is already created by the time this runs, so a
// failure here is reported as a count, and the caller says "created, but".
export const attachStagedToInvoice = async (
  token,
  invoiceId,
  is_sales_invoice,
  { payments = [], images = [] },
) => {
  let paymentFailures = 0;
  let imageFailures = 0;

  for (const payment of payments) {
    try {
      const ok = await createPayment(
        token,
        invoiceId,
        is_sales_invoice,
        paymentRequestBody(payment.fields, payment.imageFile),
      );
      if (!ok) paymentFailures += 1;
    } catch (error) {
      console.log("Error attaching a payment:", error);
      paymentFailures += 1;
    }
  }

  for (const image of images) {
    try {
      const formData = new FormData();
      formData.append("image", image.file);
      if (image.caption) formData.append("caption", image.caption);
      const ok = await uploadInvoiceImage(token, invoiceId, is_sales_invoice, formData);
      if (!ok) imageFailures += 1;
    } catch (error) {
      console.log("Error attaching an image:", error);
      imageFailures += 1;
    }
  }

  return { paymentFailures, imageFailures };
};

// An invoice carries several photos - the signed delivery note, the goods as
// they arrived, the supplier's own bill. Nested under the invoice, so which
// one an image belongs to never travels in the payload.
export const getInvoiceImages = async (token, invoiceId, is_sales_invoice) => {
  try {
    const res = await apiClient.get(
      `${is_sales_invoice ? "sales" : "purchase"}-invoices/${invoiceId}/images/`,
      { headers: { Authorization: token } },
    );

    if (res.status !== 200) {
      console.log("Error fetching invoice images");
      return null;
    }

    return res.data;
  } catch (error) {
    console.log("Error fetching invoice images:", error);
    return null;
  }
};

export const uploadInvoiceImage = async (token, invoiceId, is_sales_invoice, formData) => {
  try {
    const res = await apiClient.post(
      `${is_sales_invoice ? "sales" : "purchase"}-invoices/${invoiceId}/images/`,
      formData,
      {
        headers: {
          Authorization: token,
          "Content-Type": "multipart/form-data",
        },
      },
    );

    if (res.status === 201) return true;

    console.log("Error uploading invoice image.");
    return false;
  } catch (error) {
    console.log("Error uploading invoice image:", error);
    return false;
  }
};

export const deleteInvoiceImage = async (token, invoiceId, is_sales_invoice, imageId) => {
  try {
    const res = await apiClient.delete(
      `${is_sales_invoice ? "sales" : "purchase"}-invoices/${invoiceId}/images/${imageId}/`,
      { headers: { Authorization: token } },
    );

    if (res.status === 204) return true;

    console.log("Error deleting invoice image.");
    return false;
  } catch (error) {
    console.log("Error deleting invoice image:", error);
    return false;
  }
};

// `data` may be a plain object or a FormData. A payment can carry a photo of
// the slip or the cheque, and a file only reaches the server as multipart -
// but the dialog sends a plain object when there is no photo, which keeps the
// numbers typed rather than stringified.
export const createPayment = async (token, invoiceId, is_sales_payment, data) => {
  try {
    const isMultipart = typeof FormData !== "undefined" && data instanceof FormData;
    const res = await apiClient.post(`${invoiceResource(is_sales_payment)}/${invoiceId}/payments/`, data, {
      headers: isMultipart
        ? { Authorization: token, "Content-Type": "multipart/form-data" }
        : { Authorization: token },
    });
    if (res.status === 201) return true;
    console.log("Error creating payment.");
    return false;
  } catch (error) {
    console.log("Error creating payment:", error);
    return false;
  }
};

export const updatePayment = async (token, invoiceId, is_sales_payment, paymentId, data) => {
  try {
    const res = await apiClient.put(`${invoiceResource(is_sales_payment)}/${invoiceId}/payments/${paymentId}/`, data, {
      headers: { Authorization: token },
    });
    if (res.status === 200) return true;
    console.log("Error updating payment.");
    return false;
  } catch (error) {
    console.log("Error updating payment:", error);
    return false;
  }
};

export const deletePayment = async (token, invoiceId, is_sales_payment, paymentId) => {
  try {
    const res = await apiClient.delete(`${invoiceResource(is_sales_payment)}/${invoiceId}/payments/${paymentId}/`, {
      headers: { Authorization: token },
    });
    if (res.status === 204) return true;
    console.log("Error deleting payment.");
    return false;
  } catch (error) {
    console.log("Error deleting payment:", error);
    return false;
  }
};

// Deletes one of an invoice's automatic refunds (recorded when an update left
// it paid for more than it bills). The excess then stays with the party, as
// credit on their khaata.
export const deleteInvoiceRefund = async (token, invoiceId, is_sales_invoice, transactionId) => {
  try {
    const res = await apiClient.post(
      `${invoiceResource(is_sales_invoice)}/${invoiceId}/delete-refund/`,
      { transaction_id: transactionId },
      { headers: { Authorization: token } },
    );
    if (res.status === 200) return true;
    console.log("Error deleting refund.");
    return false;
  } catch (error) {
    console.log("Error deleting refund:", error);
    return false;
  }
};

// Runs what an update screen held until Update Invoice, around the invoice's
// own update: deletions BEFORE it and new payments AFTER it. The order is the
// server's refund rule - a payment deleted first is not counted as paid when
// the update works out whether the invoice is now overpaid, and a new payment
// is checked against the updated total.
//
// `update` is the invoice update call; this returns { updated, failures },
// where failures counts the held actions that did not go through. Never
// throws.
export const applyHeldPayments = async (
  token,
  invoiceId,
  is_sales_invoice,
  held,
  update,
) => {
  let failures = 0;

  for (const payment of held.deletes || []) {
    if (!(await deletePayment(token, invoiceId, is_sales_invoice, payment.id))) failures += 1;
  }
  for (const refundId of held.refundDeletes || []) {
    if (!(await deleteInvoiceRefund(token, invoiceId, is_sales_invoice, refundId))) failures += 1;
  }

  let updated = false;
  try {
    updated = await update();
  } catch (error) {
    console.log("Error updating invoice:", error);
  }
  // Without the update, a new payment would be checked against the old
  // total, so none is sent.
  if (!updated) return { updated: false, failures };

  const { paymentFailures } = await attachStagedToInvoice(
    token, invoiceId, is_sales_invoice, { payments: held.adds || [], images: [] });

  return { updated: true, failures: failures + paymentFailures };
};

// ---------------------------------------------------------------------------
// Backlog
// ---------------------------------------------------------------------------
//
// Two sides. The owner's pages use /backlog-entries/, /backlog-batches/ and
// the glossary endpoints. The entry screens use /backlog-work/ only - the one
// API a data entry account can reach - and the owner uses the same screens to
// review a page, so the record calls below serve both.

export const backlogEntriesAPIPackage = new APIPackage("backlog-entries");

// { ok, status, data, error }: the entry screens act on the reason a call
// failed - a page someone else took (409), a field the server refused - so a
// bare true/false is not enough here.
const backlogCall = async (method, url, token, data = undefined, headers = {}, config = {}) => {
  try {
    const res = await apiClient.request({
      method,
      url,
      data,
      headers: { Authorization: token, ...headers },
      ...config,
    });
    return { ok: true, status: res.status, data: res.data, error: null };
  } catch (error) {
    console.log(`Error calling ${url}:`, error);
    return {
      ok: false,
      status: error?.response?.status ?? null,
      data: error?.response?.data ?? null,
      error: firstFieldError(error, "Something went wrong. Please try again."),
    };
  }
};

const MULTIPART = { "Content-Type": "multipart/form-data" };

// -- The owner ---------------------------------------------------------------

// No timeout: a book's worth of photos, or its zip, takes as long as the
// connection needs - the client's 30 seconds would abandon it half sent.
// onProgress gets { loaded, total } in bytes; `signal` cancels the upload.
//
// The failures an upload meets have no useful body, so they get words of
// their own. With no answer at all, the browser reports no status: the
// request never got through, or nginx answered it itself - its 413, 502 and
// 504 carry no CORS header, so the browser cannot read them either. The hook
// tells those apart by how much was sent (useBacklogUpload); this message is
// for nothing sent at all. A gateway error Django's side did answer comes
// after the photos arrived, so some pages may already be in the queue.
export const uploadBacklogBatch = async (token, formData, onProgress = null, signal = undefined) => {
  const res = await backlogCall("post", "/backlog-batches/", token, formData, MULTIPART, {
    timeout: 0,
    signal,
    onUploadProgress: onProgress
      ? (event) => onProgress({ loaded: event.loaded, total: event.total ?? null })
      : undefined,
  });
  if (res.ok) return res;
  if (signal?.aborted) return { ...res, cancelled: true, error: null };
  if (res.status === null) {
    return { ...res, error: "Nothing was sent: the photos could not be read, or the server could not be reached. Check the connection, pick the photos again and retry." };
  }
  if (res.status === 413) {
    return { ...res, error: "The server refused the upload as too large. Send fewer photos at a time." };
  }
  if ([502, 503, 504].includes(res.status)) {
    return { ...res, error: "The server stopped answering while it saved the pages. Some may already be in the queue - check the backlog before uploading them again." };
  }
  return res;
};

export const getBacklogMetrics = async (token) => {
  const res = await backlogCall("get", "/backlog-entries/metrics/", token);
  return res.ok ? res.data : null;
};

export const getBacklogReviewQueue = async (token) => {
  const res = await backlogCall("get", "/backlog-entries/review-queue/", token);
  return res.ok ? res.data : null;
};

export const approveBacklogEntry = (token, id) =>
  backlogCall("post", `/backlog-entries/${id}/approve/`, token, {});

export const sendBackBacklogEntry = (token, id, reason) =>
  backlogCall("post", `/backlog-entries/${id}/send-back/`, token, { reason });

// A page nobody could read goes back to the pool, with a better photo when
// one is given.
export const requeueBacklogEntry = (token, id, imageFile = null) => {
  if (!imageFile) return backlogCall("post", `/backlog-entries/${id}/requeue/`, token, {});
  const body = new FormData();
  body.append("image", imageFile);
  return backlogCall("post", `/backlog-entries/${id}/requeue/`, token, body, MULTIPART);
};

// Takes a page off whoever has it open.
export const releaseBacklogEntry = (token, id) =>
  backlogCall("post", `/backlog-entries/${id}/release/`, token, {});

export const getBacklogGlossary = async (token) => {
  const res = await backlogCall("get", "/backlog-glossary/", token);
  return res.ok ? res.data : null;
};

export const createGlossaryTerm = (token, data) =>
  backlogCall("post", "/backlog-glossary/", token, data);

export const updateGlossaryTerm = (token, id, data) =>
  backlogCall("put", `/backlog-glossary/${id}/`, token, data);

export const deleteGlossaryTerm = (token, id) =>
  backlogCall("delete", `/backlog-glossary/${id}/`, token);

export const getGlossarySuggestions = async (token) => {
  const res = await backlogCall("get", "/backlog-glossary-suggestions/", token);
  return res.ok ? res.data : null;
};

export const approveGlossarySuggestion = (token, id, overrides = {}) =>
  backlogCall("post", `/backlog-glossary-suggestions/${id}/approve/`, token, overrides);

export const rejectGlossarySuggestion = (token, id) =>
  backlogCall("post", `/backlog-glossary-suggestions/${id}/reject/`, token, {});

// -- The entry screens -------------------------------------------------------

// `type` narrows the pool to one kind of page (the person's own open page
// still comes first); null is every kind, in the queue's order.
export const getWorkQueue = async (token, type = null) => {
  const res = await backlogCall("get", `/backlog-work/queue/${type ? `?type=${type}` : ""}`, token);
  return res.ok ? res.data : null;
};

export const getWorkEntry = (token, id) =>
  backlogCall("get", `/backlog-work/${id}/`, token);

// 409 when someone else took the page first, or this user already has one
// open - the queue then tries the next page.
export const claimWorkEntry = (token, id) =>
  backlogCall("post", `/backlog-work/${id}/claim/`, token, {});

export const releaseWorkEntry = (token, id) =>
  backlogCall("post", `/backlog-work/${id}/release/`, token, {});

export const cantReadWorkEntry = (token, id, note, secondsSpent) =>
  backlogCall("post", `/backlog-work/${id}/cant-read/`, token, { note, seconds_spent: secondsSpent });

// An invoice across several pages (BUGS #003). Adding without a pageId joins
// the page uploaded after this invoice's last; each answers with the page as
// the entry screen shows it, its `pages` included.
export const addWorkPage = (token, id, pageId = null) =>
  backlogCall("post", `/backlog-work/${id}/pages/`, token, pageId ? { page_id: pageId } : {});

export const getJoinablePages = (token, id) =>
  backlogCall("get", `/backlog-work/${id}/pages/`, token);

export const detachWorkPage = (token, id, pageId) =>
  backlogCall("delete", `/backlog-work/${id}/pages/${pageId}/`, token);

export const submitWorkEntry = (token, id, secondsSpent) =>
  backlogCall("post", `/backlog-work/${id}/submit/`, token, { seconds_spent: secondsSpent });

// kind: "sales-invoice" or "purchase-invoice". The body is exactly what the
// invoice create screens post.
export const postWorkInvoice = (token, id, kind, data) =>
  backlogCall("post", `/backlog-work/${id}/${kind}/`, token, data);

export const postWorkStockLine = (token, id, data) =>
  backlogCall("post", `/backlog-work/${id}/inventory/`, token, data);

export const getWorkOutput = (token, id, outputId) =>
  backlogCall("get", `/backlog-work/${id}/outputs/${outputId}/`, token);

export const updateWorkOutput = (token, id, outputId, data) =>
  backlogCall("put", `/backlog-work/${id}/outputs/${outputId}/`, token, data);

export const deleteWorkOutput = (token, id, outputId) =>
  backlogCall("delete", `/backlog-work/${id}/outputs/${outputId}/`, token);

// A payment written on the bill. The body is paymentRequestBody's: a plain
// object, or FormData with a photo.
export const postWorkPayment = (token, id, outputId, body) =>
  backlogCall("post", `/backlog-work/${id}/outputs/${outputId}/payments/`, token, body,
    body instanceof FormData ? MULTIPART : {});

// What the khaata settles onto this invoice and how much one more payment may
// be - the standard dialog's figures, without the party's balance.
export const getWorkSettlement = async (token, id, outputId) => {
  const res = await backlogCall("get", `/backlog-work/${id}/outputs/${outputId}/settlement/`, token);
  return res.ok ? res.data : null;
};

export const deleteWorkPayment = (token, id, outputId, paymentId) =>
  backlogCall("delete", `/backlog-work/${id}/outputs/${outputId}/payments/${paymentId}/`, token);

// A customer or supplier the page names that MarketPro lacks, created from
// the open page (BUGS.md #006). Each answers with the new record's id and
// name. No opening balance from a page: the server ignores one.
export const createWorkCustomer = (token, id, data) =>
  backlogCall("post", `/backlog-work/${id}/new-customer/`, token, data);

export const createWorkSupplier = (token, id, data) =>
  backlogCall("post", `/backlog-work/${id}/new-supplier/`, token, data);

// A product a stock page counts that MarketPro lacks - or new variants of
// one it has - created without stock: the stock line entered next is the
// count. A stock page only; an invoice never creates a product. Each
// answers with the product and the new variants' ids and names.
export const createWorkProduct = (token, id, data) =>
  backlogCall("post", `/backlog-work/${id}/new-product/`, token, data);

export const getWorkProductVariants = (token, id, productId) =>
  backlogCall("get", `/backlog-work/${id}/products/${productId}/variants/`, token);

export const addWorkProductVariants = (token, id, productId, data) =>
  backlogCall("post", `/backlog-work/${id}/products/${productId}/variants/`, token, data);

// The same, from the invoice create screens: no backlog page involved.
export const createCustomerWithBalance = (token, data) =>
  backlogCall("post", "/customers/create-with-balance/", token, data);

export const createSupplierWithBalance = (token, data) =>
  backlogCall("post", "/suppliers/create-with-balance/", token, data);

// Names only - variants, customers, suppliers, accounts, units, locations,
// attributes, projects - never a figure. Rate limited on the server.
// withStock (variants): each row also says whether it is in stock - yes or
// no, never how many - for a sales page to label what has run out.
// all: every record rather than the first 25, for a picker that loads its
// list once and filters it on the page (LookupCombobox).
// rows: an invoice page's product picker - marks items with no stock row or
// no count date, which a bill can't take (plans/stock-count-fixes.md 7).
export const workLookup = async (token, kind, query = "", withStock = false, all = false, rows = false) => {
  const res = await backlogCall(
    "get",
    `/backlog-work/lookup/${kind}/?q=${encodeURIComponent(query)}${withStock ? "&stock=1" : ""}${all ? "&all=1" : ""}${rows ? "&rows=1" : ""}`,
    token);
  return res.ok ? res.data : [];
};

export const getWorkGlossary = async (token) => {
  const res = await backlogCall("get", "/backlog-work/glossary/", token);
  return res.ok ? res.data : null;
};

export const suggestGlossaryTerm = (token, data) =>
  backlogCall("post", "/backlog-work/glossary-suggestions/", token, data);

// ---------------------------------------------------------------------------
// Accounting
// ---------------------------------------------------------------------------

export const moneyAccountsAPIPackage = new APIPackage("money-accounts");
export const transactionsAPIPackage = new APIPackage("transactions");
// Raw rows, unlike getSalesInvoiceList/getPurchaseInvoiceList which map through
// the display transforms and turn totals into "PKR 10,000" strings. The
// transaction screen's invoice pickers need the numbers.
export const salesInvoicesAPIPackage = new APIPackage("sales-invoices");
export const purchaseInvoicesAPIPackage = new APIPackage("purchase-invoices");
export const partyOpeningBalancesAPIPackage = new APIPackage("party-opening-balances");

/**
 * Turns a DRF error body into one line a user can act on.
 *
 * A bare boolean return meant every failure showed the same generic message,
 * so "accumulated amount cannot exceed invoice total" reached nobody.
 */
const firstFieldError = (error, fallback) => {
  if (error?.response?.status === 403) return null;   // the interceptor toasts
  const data = error?.response?.data;
  if (!data) return fallback;
  if (typeof data === "string") return data;
  if (data.detail) return data.detail;

  const firstKey = Object.keys(data)[0];
  if (!firstKey) return fallback;
  const value = data[firstKey];
  return Array.isArray(value) ? value[0] : String(value);
};

/**
 * Returns { ok, data, error }. `ok` is true only when the server answered 201
 * AND the body carries an id — the create path used to answer 201 with the
 * submitted payload echoed back for writes that never happened, so the status
 * alone is not proof a row exists.
 */
export const createTransaction = async (token, formData) => {
  try {
    const res = await apiClient.post("/transactions/", formData, {
      headers: {
        Authorization: token,
        "Content-Type": "multipart/form-data",
      },
    });
    const created = res.status === 201 && Boolean(res.data?.id);
    return {
      ok: created,
      data: res.data,
      error: created ? null : "Failed to record transaction.",
    };
  } catch (error) {
    console.log("Error creating transaction:", error);
    return {
      ok: false,
      data: null,
      error: firstFieldError(error, "Failed to record transaction."),
    };
  }
};

export const updateTransaction = async (token, id, formData) => {
  try {
    const res = await apiClient.put(`/transactions/${id}/`, formData, {
      headers: {
        Authorization: token,
        "Content-Type": "multipart/form-data",
      },
    });
    return {
      ok: res.status === 200,
      data: res.data,
      error: res.status === 200 ? null : "Failed to update transaction.",
    };
  } catch (error) {
    console.log("Error updating transaction:", error);
    return {
      ok: false,
      data: null,
      error: firstFieldError(error, "Failed to update transaction."),
    };
  }
};

export const markChequeCleared = async (token, id) => {
  try {
    const res = await apiClient.post(`/transactions/${id}/mark-cleared/`, {}, {
      headers: { Authorization: token },
    });
    return res.status === 200;
  } catch (error) {
    console.log("Error marking cheque cleared:", error);
    return false;
  }
};

export const markChequeBounced = async (token, id) => {
  try {
    const res = await apiClient.post(`/transactions/${id}/mark-bounced/`, {}, {
      headers: { Authorization: token },
    });
    return res.status === 200;
  } catch (error) {
    console.log("Error marking cheque bounced:", error);
    return false;
  }
};

export const getPendingCheques = async (token) => {
  try {
    const res = await apiClient.get("transactions/pending-cheques/", {
      headers: { Authorization: token },
    });
    if (res.status == 200) {
      return res.data;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const getCashInHand = async (token, asOf = null) => {
  try {
    const res = await apiClient.get(
      `accounting-kpis/cash-in-hand/${asOf ? `?as_of=${asOf}` : ""}`,
      { headers: { Authorization: token } }
    );
    if (res.status == 200) {
      return res.data.cash_in_hand;
    }
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const getReceivables = async (token) => {
  try {
    const res = await apiClient.get("accounting-kpis/receivables/", {
      headers: { Authorization: token },
    });
    if (res.status == 200) {
      return res.data.receivables;
    }
  } catch (error) {
    console.log(error);
    return null;
  }
};

/**
 * Parties still carrying an unsettled opening balance, with what is left on
 * it. Not the same as getPayables/getReceivables, which include invoice debt.
 * The khaata's pool (on-account payments, credit notes) settles the opening
 * balance first and then pending invoices, so "left on it" is what the pool
 * has not reached yet.
 */
export const getOpeningBalances = async (token, side = "payable") => {
  try {
    const res = await apiClient.get(
      `accounting-kpis/opening-balances/?side=${side}`,
      { headers: { Authorization: token } },
    );
    if (res.status === 200) {
      return res.data.opening_balances;
    }
    return null;
  } catch (error) {
    console.log("Error fetching opening balances:", error);
    return null;
  }
};

/**
 * Everything one party's money could settle, oldest first: their uncleared
 * opening balance, then every invoice with room left.
 *
 * `room` here is authoritative and must NOT be recomputed on the client.
 * invoicePending() in utils.js subtracts amount_paid, which excludes pending
 * cheques, so it would offer money the server then refuses.
 */
/**
 * Set, replace or clear one side of a person's opening balance (one per
 * side, whatever roles they hold). An amount of 0 clears it. The server
 * decides which khaata it counts on when it is first saved.
 */
export const saveOpeningBalance = async (token, { personId, side, amount, asOfDate }) => {
  try {
    const existing = await partyOpeningBalancesAPIPackage.list(
      token, `?person=${personId}&side=${side}`);
    const row = Array.isArray(existing) ? existing[0] : null;
    if (!amount) {
      return row ? await partyOpeningBalancesAPIPackage.delete(token, row.id) : true;
    }
    const payload = { person: personId, side, amount, as_of_date: asOfDate };
    return row
      ? await partyOpeningBalancesAPIPackage.update(token, row.id, payload)
      : await partyOpeningBalancesAPIPackage.create(token, payload);
  } catch (error) {
    console.log("Error saving opening balance:", error);
    return false;
  }
};

/**
 * What a payment can settle. Pass { personId, direction: "in" | "out" } for
 * the person page (works without the role on that side), or a customerId /
 * supplierId. The answer carries `advance`: the other side's advance the
 * payment pays back first, and `has_role`.
 */
export const getSettleableItems = async (token, { customerId, supplierId, personId, direction }) => {
  try {
    const query = personId
      ? `person_id=${personId}&direction=${direction}`
      : customerId
        ? `customer_id=${customerId}`
        : `supplier_id=${supplierId}`;
    const res = await apiClient.get(
      `accounting-kpis/settleable-items/?${query}`,
      { headers: { Authorization: token } },
    );
    if (res.status === 200) {
      return res.data;
    }
    return null;
  } catch (error) {
    console.log("Error fetching settleable items:", error);
    return null;
  }
};

/**
 * One amount against several ticked items. The server writes one transaction
 * per settled item, atomically, and answers with the rows it actually wrote —
 * so `ok` requires a non-empty list, not just a 201.
 */
export const recordPartyPayment = async (token, formData) => {
  try {
    const res = await apiClient.post("/transactions/record-payment/", formData, {
      headers: {
        Authorization: token,
        "Content-Type": "multipart/form-data",
      },
    });
    const created = res.status === 201 && Array.isArray(res.data) && res.data.length > 0;
    return {
      ok: created,
      data: res.data,
      error: created ? null : "Failed to record the payment.",
    };
  } catch (error) {
    console.log("Error recording party payment:", error);
    return {
      ok: false,
      data: null,
      error: firstFieldError(error, "Failed to record the payment."),
    };
  }
};

export const getPayables = async (token) => {
  try {
    const res = await apiClient.get("accounting-kpis/payables/", {
      headers: { Authorization: token },
    });
    if (res.status == 200) {
      return res.data.payables;
    }
  } catch (error) {
    console.log(error);
    return null;
  }
};

// `period` narrows Total Business only; the balance is always everything.
export const getCustomerSummary = async (token, customerId, period = null) => {
  try {
    const res = await apiClient.get(`/customers/${customerId}/summary/${withPeriod("", period)}`, {
      headers: { Authorization: token },
    });
    if (res.status === 200) {
      return res.data;
    }
    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const getSupplierSummary = async (token, supplierId, period = null) => {
  try {
    const res = await apiClient.get(`/suppliers/${supplierId}/summary/${withPeriod("", period)}`, {
      headers: { Authorization: token },
    });
    if (res.status === 200) {
      return res.data;
    }
    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const getPartyLedger = async (token, params) => {
  try {
    const query = new URLSearchParams(
      Object.entries(params || {}).filter(([, value]) => value)
    ).toString();
    const res = await apiClient.get(
      `accounting-kpis/party-ledger/${query ? `?${query}` : ""}`,
      { headers: { Authorization: token } }
    );
    if (res.status == 200) {
      return res.data.party_ledger;
    }
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const getDayBook = async (token, date = null) => {
  try {
    const res = await apiClient.get(
      `accounting-kpis/day-book/${date ? `?date=${date}` : ""}`,
      { headers: { Authorization: token } }
    );
    if (res.status == 200) {
      return res.data.day_book;
    }
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const getDailySummary = async (token, date = null) => {
  try {
    const res = await apiClient.get(
      `accounting-kpis/daily-summary/${date ? `?date=${date}` : ""}`,
      { headers: { Authorization: token } }
    );
    if (res.status == 200) {
      return res.data.daily_summary;
    }
  } catch (error) {
    console.log(error);
    return null;
  }
};

// With a period the response also carries `selected` - the estimate for it.
export const getProfitEstimate = async (token, period = null) => {
  try {
    const res = await apiClient.get(`accounting-kpis/profit-estimate/${withPeriod("", period)}`, {
      headers: { Authorization: token },
    });
    if (res.status == 200) {
      return res.data.profit_estimate;
    }
  } catch (error) {
    console.log(error);
    return null;
  }
};

// Net cash movement over the Accounting page's period, custom and all time
// included: { trend, period } - or null when it fails. All time is asked for
// by name: withPeriod sends nothing for it, which a trend reads as this month.
export const getCashTrend = async (token, period) => {
  const query = period?.key === "all" ? "?period=all" : withPeriod("", period);
  try {
    const res = await apiClient.get(`accounting-kpis/cash-trend/${query}`, {
      headers: { Authorization: token },
    });
    if (res.status === 200) return res.data;
    return null;
  } catch (error) {
    console.log("Error fetching the cash trend:", error);
    return null;
  }
};

export const getMonthlyCashTrend = async (token) => {
  try {
    const res = await apiClient.get("accounting-kpis/monthly-cash-trend/", {
      headers: { Authorization: token },
    });
    if (res.status == 200) {
      return res.data.monthly_cash_trend;
    }
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const toggleMoneyAccountActive = async (token, id) => {
  try {
    const res = await apiClient.post(`/money-accounts/${id}/toggle-active/`, {}, {
      headers: { Authorization: token },
    });
    return res.status === 200;
  } catch (error) {
    console.log("Error toggling money account status:", error);
    return false;
  }
};

export const setDefaultMoneyAccount = async (token, id) => {
  try {
    const res = await apiClient.post(`/money-accounts/${id}/set-default/`, {}, {
      headers: { Authorization: token },
    });
    return res.status === 200;
  } catch (error) {
    console.log("Error setting default money account:", error);
    return false;
  }
};

// Names the buyer on a walk-in invoice. The customer is created and the invoice
// reassigned in one transaction server-side, so there is no window where a new
// customer exists that no invoice points at.
// Returns { invoice, whatsapp } — whatsapp is null when the number is unusable.
export const captureInvoiceCustomer = async (token, invoiceId, customerData) => {
  try {
    const res = await apiClient.post(
      `sales-invoices/${invoiceId}/capture-customer/`,
      customerData,
      {
        headers: {
          Authorization: token,
        },
      },
    );

    if (res.status === 200) {
      return res.data;
    }
    return null;
  } catch (error) {
    console.log(error.response?.data || error);
    return null;
  }
};

// ---------------------------------------------------------------------------
// Targets
// ---------------------------------------------------------------------------

export const targetsAPIPackage = new APIPackage("targets");
export const manualDataPointsAPIPackage = new APIPackage("manual-data-points");

// What can be measured, and what each measure allows as a filter or a subject.
// Entity options are not included: a shop can have thousands of customers, so
// the form loads those from the existing list endpoints instead.
export const getTargetCatalogue = async (token) => {
  try {
    const res = await apiClient.get("targets/catalogue/", {
      headers: { Authorization: token },
    });
    if (res.status === 200) {
      return res.data.catalogue;
    }
    return null;
  } catch (error) {
    console.log("Error fetching target catalogue:", error);
    return null;
  }
};

export const getTargetsSummary = async (token) => {
  try {
    const res = await apiClient.get("target-kpis/summary/", {
      headers: { Authorization: token },
    });
    if (res.status === 200) {
      return res.data.summary;
    }
    return null;
  } catch (error) {
    console.log("Error fetching targets summary:", error);
    return null;
  }
};

// One request for every card. Progress is computed on read server-side, and the
// server measures each distinct question once, which it cannot do if the client
// asks per target.
export const getTargetsDashboard = async (token, params) => {
  try {
    const query = new URLSearchParams(
      Object.entries(params || {}).filter(([, value]) => value),
    ).toString();
    const res = await apiClient.get(
      `target-kpis/dashboard/${query ? `?${query}` : ""}`,
      { headers: { Authorization: token } },
    );
    if (res.status === 200) {
      return res.data.dashboard;
    }
    return null;
  } catch (error) {
    console.log("Error fetching targets dashboard:", error);
    return null;
  }
};

export const getTargetProgress = async (token, params) => {
  try {
    const query = new URLSearchParams(
      Object.entries(params || {}).filter(([, value]) => value),
    ).toString();
    const res = await apiClient.get(
      `target-kpis/progress/${query ? `?${query}` : ""}`,
      { headers: { Authorization: token } },
    );
    if (res.status === 200) {
      return res.data.progress;
    }
    return null;
  } catch (error) {
    console.log("Error fetching target progress:", error);
    return null;
  }
};

// Copies a target and its filters into a new one. The only way to carry an
// arrangement into a new period, since a target whose period has ended is
// read-only.
export const duplicateTarget = async (token, id) => {
  try {
    const res = await apiClient.post(
      `targets/${id}/duplicate/`,
      {},
      { headers: { Authorization: token } },
    );
    return res.status === 201;
  } catch (error) {
    console.log("Error duplicating target:", error);
    return false;
  }
};

// ── Period summaries and trends ──────────────────────────────────────────────
// A list page sends its table's own query (search or filters) with the period
// added (withPeriod), so its cards describe exactly the rows it shows. The
// dashboard sends a period alone.

const getSummary = async (token, path, query) => {
  try {
    const res = await apiClient.get(`${path}${query || ""}`, {
      headers: { Authorization: token },
    });
    if (res.status === 200) {
      return res.data;
    }
    return null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const getSalesSummary = (token, query = "") =>
  getSummary(token, "/sales-invoices/summary/", query);

export const getPurchasesSummary = (token, query = "") =>
  getSummary(token, "/purchase-invoices/summary/", query);

export const getExpensesSummary = (token, query = "") =>
  getSummary(token, "/expenses/summary/", query);

export const getTransactionsSummary = (token, query = "") =>
  getSummary(token, "/transactions/summary/", query);

export const getReturnedItemsSummary = (token, query = "") =>
  getSummary(token, "/returned-items/summary/", query);

// { trend: [{ label, value, ... }], period: { key, date_from, date_to } }
export const getSalesTrend = (token, period) =>
  getSummary(token, "sales-kpis/sales-trend/", withPeriod("", period));

export const getExpensesTrend = (token, period) =>
  getSummary(token, "expenses-kpis/expenses-trend/", withPeriod("", period));

// The Book of Business: the day book and its summary over a period or a
// custom range. Each returns the payload with its date_from / date_to.
export const getBook = async (token, period) => {
  const data = await getSummary(token, "accounting-kpis/day-book/", withPeriod("", period));
  return data ? data.day_book : null;
};

export const getBookSummary = async (token, period) => {
  const data = await getSummary(token, "accounting-kpis/daily-summary/", withPeriod("", period));
  return data ? data.daily_summary : null;
};

/**
 * The loans deleting these transactions would take, each with the recoveries
 * or repayments that go with it: { loans, others }, or null on failure.
 */
export const getTransactionsDeletePreview = async (token, ids) => {
  try {
    const res = await apiClient.post(
      "/transactions/delete-preview/",
      { transaction_ids: ids },
      { headers: { Authorization: token } },
    );
    return res.status === 200 ? res.data : null;
  } catch (error) {
    console.log("Error loading the delete preview:", error);
    return null;
  }
};

// ── People (one record per person; customer and supplier are roles) ────────────

export const peopleAPIPackage = new APIPackage("people");

const peopleRequest = async (token, method, url, data, fallback) => {
  try {
    const res = await apiClient.request({
      method, url, data, headers: { Authorization: token },
    });
    return { ok: res.status >= 200 && res.status < 300, data: res.data, error: null };
  } catch (error) {
    console.log(`Error on ${method.toUpperCase()} ${url}:`, error);
    return {
      ok: false,
      data: error?.response?.data || null,
      error: firstFieldError(error, fallback),
    };
  }
};

/** ?role=customer|supplier|none, ?active=true|false, ?side=receivable|payable|both, ?search= */
export const getPeopleList = async (token, params = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, value]) => value !== null && value !== undefined && value !== "")
  ).toString();
  return peopleAPIPackage.list(token, query ? `?${query}` : null);
};

export const getPerson = async (token, id) => peopleAPIPackage.detail(token, id);

/** { name, phone, email, city, address, business_name, notes, roles, opening_balances } */
export const createPerson = async (token, data) =>
  peopleRequest(token, "post", "/people/", data, "Failed to create the person.");

/** role: customer | supplier; action: add | activate | deactivate */
export const changePersonRole = async (token, id, role, action) =>
  peopleRequest(token, "post", `/people/${id}/roles/`, { role, action }, "Failed to change the role.");

export const getPersonDeletePreview = async (token, id) => {
  const res = await peopleRequest(token, "get", `/people/${id}/delete-preview/`, undefined, "Failed to load what would be deleted.");
  return res.ok ? res.data : null;
};

export const deletePerson = async (token, id, confirmName) =>
  peopleRequest(token, "delete", `/people/${id}/`, { confirm_name: confirmName }, "Failed to delete the person.");

/** Only for people with no records; the answer names anyone refused. */
export const bulkDeletePeople = async (token, ids) =>
  peopleRequest(token, "post", "/people/bulk-delete/", { person_ids: ids }, "Failed to delete.");

export const getPeopleDuplicates = async (token) => {
  const res = await peopleRequest(token, "get", "/people/duplicates/", undefined, "Failed to load likely duplicates.");
  return res.ok ? res.data : null;
};

export const mergePeople = async (token, keptId, otherId, { name, phone } = {}) =>
  peopleRequest(token, "post", `/people/${keptId}/merge/`, { other_id: otherId, name, phone },
      "Failed to merge.");

/** A set-off: the same amount off both sides of one person; no money moves. */
export const recordSetOff = async (token, { personId, amount, date, notes }) =>
  peopleRequest(token, "post", "/transactions/set-off/", { person_id: personId, amount, date, notes },
      "Failed to record the set-off.");

export const updateSetOff = async (token, group, changes) =>
  peopleRequest(token, "patch", `/transactions/set-off/${group}/`, changes, "Failed to change the set-off.");

export const deleteSetOff = async (token, group) =>
  peopleRequest(token, "delete", `/transactions/set-off/${group}/`, undefined, "Failed to delete the set-off.");

// ---------------------------------------------------------------------------
// Business settings (plans/invoice-personalization.md): details, invoice look
// and the terms schedule. Each returns { ok, data, error }.
// ---------------------------------------------------------------------------

export const getBusinessSettings = async (token) =>
  peopleRequest(token, "get", "/business-settings/", undefined, "Failed to load the business settings.");

/** `data` is FormData when a logo is attached, else a plain object.
 *  FormData must go as multipart: apiClient's default JSON content type makes
 *  axios turn FormData into JSON, and the logo file is lost on the way. */
export const updateBusinessSettings = async (token, data) => {
  const url = "/business-settings/";
  const fallback = "Failed to save the business settings.";
  if (!(data instanceof FormData)) return peopleRequest(token, "patch", url, data, fallback);
  try {
    const res = await apiClient.patch(url, data, {
      headers: { Authorization: token, "Content-Type": "multipart/form-data" },
    });
    return { ok: res.status >= 200 && res.status < 300, data: res.data, error: null };
  } catch (error) {
    console.log(`Error on PATCH ${url}:`, error);
    return { ok: false, data: error?.response?.data || null, error: firstFieldError(error, fallback) };
  }
};

export const getInvoiceTerms = async (token) =>
  peopleRequest(token, "get", "/business-settings/terms/", undefined, "Failed to load the terms.");

export const createInvoiceTerms = async (token, data) =>
  peopleRequest(token, "post", "/business-settings/terms/", data, "Failed to save the terms.");

export const updateInvoiceTerms = async (token, id, data) =>
  peopleRequest(token, "patch", `/business-settings/terms/${id}/`, data, "Failed to save the terms.");

export const deleteInvoiceTerms = async (token, id) =>
  peopleRequest(token, "delete", `/business-settings/terms/${id}/`, undefined, "Failed to delete the terms.");

/** What a version from `appliesFrom` would reach: { start, end, invoice_count, by_status }.
 *  `excludeId` leaves out the version being edited. Nothing is written. */
export const getTermsImpact = async (token, appliesFrom, excludeId = null) => {
  const query = new URLSearchParams({ applies_from: appliesFrom });
  if (excludeId) query.set("exclude", excludeId);
  return peopleRequest(token, "get", `/business-settings/terms/impact/?${query}`, undefined,
    "Failed to count the invoices.");
};

// ── Services (Phase I): jobs, worker rates, service invoices received ─────────
//
// One `services` permission covers all three. Every call answers
// { ok, data, error } so a page can show the server's own reason.

export const SERVICE_PURCHASE_INVOICES = "service-purchase-invoices";

const servicesRequest = (token, method, url, data, fallback) =>
  peopleRequest(token, method, url, data, fallback);

const queryOf = (params = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, value]) => value !== null && value !== undefined && value !== "")
  ).toString();
  return query ? `?${query}` : "";
};

/** The jobs; ?search=, ?is_active=true|false. Returns the rows, or null. */
export const getJobsList = async (token, params = {}) => {
  const res = await servicesRequest(token, "get", `/jobs/${queryOf(params)}`, undefined, "Failed to load jobs.");
  return res.ok ? res.data : null;
};

/** A search query as the list pages build it ("?search=..."). */
export const searchJobs = async (token, searchQuery = null) => {
  const res = await servicesRequest(token, "get", `/jobs/${searchQuery || ""}`, undefined, "Failed to load jobs.");
  return res.ok ? res.data : null;
};

export const getJob = async (token, id) => {
  const res = await servicesRequest(token, "get", `/jobs/${id}/`, undefined, "Failed to load the job.");
  return res.ok ? res.data : null;
};

/** { name, unit (id, or null for Per job), description, is_active } */
export const createJob = (token, data) =>
  servicesRequest(token, "post", "/jobs/", data, "Failed to create the job.");

export const updateJob = (token, id, data) =>
  servicesRequest(token, "put", `/jobs/${id}/`, data, "Failed to update the job.");

/** Deletes the job with its worker rates and its lines on service invoices.
 *  When it is on invoices, `confirmName` must be its name. */
export const deleteJob = (token, id, confirmName = null) =>
  servicesRequest(token, "delete", `/jobs/${id}/`, confirmName ? { confirm_name: confirmName } : undefined,
    "Failed to delete the job.");

/** What deleting a job removes: { id, name, rates, invoices: [{ id, invoice_number, date_issued,
 *  worker, status, lines, amount, becomes_draft }], stock_rows: [{ id, name, cost_added }], needs_name } */
export const getJobDeletePreview = (token, id) =>
  servicesRequest(token, "get", `/jobs/${id}/delete-preview/`, undefined, "Failed to load what the job is on.");

/** ?job=&worker= */
export const getWorkerRates = async (token, params = {}) => {
  const res = await servicesRequest(token, "get", `/worker-rates/${queryOf(params)}`, undefined, "Failed to load the rates.");
  return res.ok ? res.data : null;
};

/** { job, worker, rate, effective_from } */
export const createWorkerRate = (token, data) =>
  servicesRequest(token, "post", "/worker-rates/", data, "Failed to add the rate.");

export const deleteWorkerRate = (token, id) =>
  servicesRequest(token, "delete", `/worker-rates/${id}/`, undefined, "Failed to delete the rate.");

/** The worker's rate for the job on a date: { rate, effective_from }, rate null when none. */
export const getRateOn = async (token, worker, job, date) => {
  const res = await servicesRequest(
    token, "get", `/worker-rates/rate-on/${queryOf({ worker, job, date })}`, undefined, "Failed to load the rate.");
  return res.ok ? res.data : null;
};

/** The list; `query` is what the list page builds (search, filters, period). */
export const getServicePurchaseInvoices = async (token, query = "") => {
  const res = await servicesRequest(
    token, "get", `/${SERVICE_PURCHASE_INVOICES}/${query || ""}`, undefined, "Failed to load service invoices.");
  return res.ok ? res.data : null;
};

export const getServicePurchaseSummary = (token, query = "") =>
  getSummary(token, `/${SERVICE_PURCHASE_INVOICES}/summary/`, query);

export const getServicePurchaseInvoice = async (token, id) => {
  const res = await servicesRequest(
    token, "get", `/${SERVICE_PURCHASE_INVOICES}/${id}/`, undefined, "Failed to load the service invoice.");
  return res.ok ? res.data : null;
};

/** { worker, invoice_number, date_issued, status, tax, notes, lines: [{ id?, job, inventory_item, quantity, rate, discount, tax }] } */
export const createServicePurchaseInvoice = (token, data) =>
  servicesRequest(token, "post", `/${SERVICE_PURCHASE_INVOICES}/`, data, "Failed to save the service invoice.");

export const updateServicePurchaseInvoice = (token, id, data) =>
  servicesRequest(token, "put", `/${SERVICE_PURCHASE_INVOICES}/${id}/`, data, "Failed to update the service invoice.");

// Cancelling is the one status a person sets; reinstating derives it again.
export const cancelServicePurchaseInvoice = (token, id) =>
  servicesRequest(token, "post", `/${SERVICE_PURCHASE_INVOICES}/${id}/cancel/`, {}, "Failed to cancel the invoice.");

export const uncancelServicePurchaseInvoice = (token, id) =>
  servicesRequest(token, "post", `/${SERVICE_PURCHASE_INVOICES}/${id}/uncancel/`, {}, "Failed to reinstate the invoice.");

export const bulkDeleteServicePurchaseInvoices = (token, ids) =>
  servicesRequest(token, "post", `/${SERVICE_PURCHASE_INVOICES}/bulk-delete/`, { invoice_ids: ids },
      "Failed to delete.");

/** { stock_rows: [{ id, name, quantity, unit_cost, cost_added }] } */
export const getServicePurchaseDeletePreview = async (token, ids) => {
  const res = await servicesRequest(
    token, "post", `/${SERVICE_PURCHASE_INVOICES}/delete-preview/`, { invoice_ids: ids }, "Failed to load what changes.");
  return res.ok ? res.data : null;
};

/** What a line's cost does to its stock row: { in_stock, average_before, average_after, applies, date }. */
export const getServiceCostPreview = async (token, { inventoryItem, date, amount, invoice }) => {
  const res = await servicesRequest(
    token, "get",
    `/${SERVICE_PURCHASE_INVOICES}/cost-preview/${queryOf({ inventory_item: inventoryItem, date, amount, invoice })}`,
    undefined, "Failed to load the preview.");
  return res.ok ? res.data : null;
};
