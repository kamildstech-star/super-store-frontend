# Super Store POS Frontend

Odoo-inspired Vue 3 + Tailwind POS. The first page is **Login**; public sign-up is not available. Once signed in, the top bar uses compact, borderless icons with tooltips for pages, profile and **Log out**. Register shortcuts and profile open in dropdown panels; press Escape or click outside to close them. The monitor icon returns to the register.

## Project setup (Windows / XAMPP)

This project has two repositories: [Vue frontend](https://github.com/kamildstech-star/super-store-frontend) and [Laravel backend](https://github.com/kamildstech-star/super-store-backend). Both run locally; the frontend talks to Laravel, and Laravel connects to MySQL.

### 1. Check prerequisites and clone

- Git, Composer 2, PHP 8.2+ with Laravel's standard extensions (including `pdo_mysql`, `mbstring`, and `fileinfo`), and Node.js 22.12+ (or 20.19+ on the Node 20 line).
- Start **MySQL** in the XAMPP Control Panel. A standalone MySQL 8.x server also works for the documented setup. If you use phpMyAdmin through XAMPP, start **Apache** for phpMyAdmin; the POS itself uses Laravel's dev server, not Apache.
- In PowerShell, check which PHP Composer will use: `where.exe php`, `php -v`, `php --ini`, and `php -m`. If PHP is missing or is the wrong version, put the correct PHP folder on your PATH and reopen PowerShell. Also check `composer --version` and `node -v`.

Run these in the parent folder where you want both projects. Skip cloning a repo you already have.

```powershell
git clone https://github.com/kamildstech-star/super-store-backend.git
git clone https://github.com/kamildstech-star/super-store-frontend.git
```

### 2. Set up Laravel and MySQL (Terminal 1)

For a new setup, create an empty database called `super_store` using phpMyAdmin or your MySQL admin tool. Use a database account with access to that database, including permission to run migrations. A database account is not a POS login.

```powershell
cd super-store-backend
composer install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Only copy `.env.example` if `.env` does not already exist. Open `.env` and set these values to match your MySQL instance:

```dotenv
APP_ENV=local
APP_URL=http://127.0.0.1:8000
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=super_store
DB_USERNAME=your_mysql_user
DB_PASSWORD="your_mysql_password"
```

Use your actual XAMPP MySQL port if it is not 3306. Keep `.env` out of Git. On a **new** installation with an empty `APP_KEY`, generate the key once. Do not replace an existing key.

```powershell
php artisan key:generate
php artisan config:clear
php artisan migrate
php artisan pos:create-user owner@example.com
php artisan serve --host=127.0.0.1 --port=8000
```

Replace `owner@example.com` with your POS account email. Set the name and a password of at least 12 characters and at most 72 bytes when prompted; there is no public registration. Leave this terminal running. Visit `http://127.0.0.1:8000/api/pos/auth/session` to check that Laravel responds with JSON; `"user": null` is normal before login.

**Optional: demo catalog and login.** Only on an empty, disposable local database, run `php artisan db:seed` to add demo categories, units and products. For the optional demo login, set `POS_DEMO_PASSWORD` to a password of at least eight characters in your private `.env`, then run `php artisan config:clear` and `php artisan db:seed --class=PosDemoUserSeeder`. Use `admin@demo.com` and the password you set. This does not reset an existing demo password. Do not seed a live store database. The demo catalog does not include opening stock.

### 3. Start the frontend (Terminal 2)

From the folder that contains both repos:

```powershell
cd super-store-frontend
npm ci
npm run dev
```

Open **http://127.0.0.1:4173** and sign in. Keep both terminals running. The dev server builds the frontend and proxies `/api/pos/*` to Laravel at **127.0.0.1:8000**. The default setup does not need a frontend API URL override. Restart `npm run dev` after pulling frontend changes. This setup is for local development, not public hosting.

### 4. Test the first sale

On the disposable database, set optional **Opening stock** when creating a test product, or add it through **Inventory → Update stock** if the product already exists with no movements. Open **Cash drawer** and enter the opening float. In **Register**, add the product and choose **Payment**. Enter the cash received and check the change due before finalizing. Verify the receipt and stock deduction, then look for the finalized order in **Orders** and **Reports**.

### Updating an existing installation

Pull both repositories in their own folders. In the backend, run `composer install`, `php artisan config:clear`, and `php artisan migrate`, then restart Laravel. In the frontend, run `npm ci` and restart `npm run dev`. Keep your existing database, `.env`, and `APP_KEY`. Do not reseed live data or use `migrate:fresh` on an existing database.

### Common setup issues

| Symptom | What to check |
| --- | --- |
| `could not find driver` | Check `php --ini` and `php -m`; enable `pdo_mysql` for the PHP CLI you actually use. |
| MySQL connection refused or access denied | Confirm MySQL is running and that host, port, credentials and database permissions match `.env`. Run `php artisan config:clear` after editing. |
| `The application environment is []` or the demo seeder refuses to run | In the backend folder, check that the file is named `.env` (not `.env.txt`), set `APP_ENV=local` for the local demo, run `php artisan config:clear`, then check `php artisan env`. |
| Frontend cannot reach Laravel | Check the JSON session URL above and verify both terminals are running on ports 8000 and 4173. Run `npm run dev` from the frontend folder. |
| **Cash entry is paused** after pulling | Make sure the running Laravel checkout is up to date, run `php artisan migrate` against the configured database, then restart Laravel and click **Check cash recovery**. |
| Laravel returns HTTP 500 | Check the first exception in `storage/logs/laravel.log` or the Laravel terminal. Do not post your `.env`, passwords or tokens. |

See the [backend README](https://github.com/kamildstech-star/super-store-backend#readme) for API details and the deployment notes. UI icons use [Remix Icon](https://github.com/Remix-Design/RemixIcon) and are bundled locally; no icon CDN is required.

## Notifications

The existing Vue frontend uses [Nuxt UI Toast](https://ui.nuxt.com/docs/components/toast); it does not require a Nuxt server. Use the shared `notify(level, message, title, key)` service from `src/notifications.js` for transient feedback. The single toast viewport works on desktop/mobile and moves into any open native dialog. Use a stable key for events that repeat quickly, such as barcode or stock checks. Keep field validation, loading indicators, and payment/refund recovery actions in their forms rather than in expiring toasts.

## Try

Management and Orders tables load one server page at a time. Search filters the whole table before paging; use Previous/Next or change Rows per page.

- Use the top-bar icons to open Products, Categories, Units, and Suppliers. Create, view and edit records in popups. In the product form, search Category, Unit or Supplier by name, code or contact details. Use the arrow keys and Enter to select an option; Escape closes the list. Results float above the form without moving other fields. Archive products or delete unused categories, units and suppliers with a separate confirmation.
- Set **Retail Price** (regular shelf price) and **Sale Price** (default checkout price), both in PKR. Products shows both prices; the register uses Sale Price.
- Add, replace or remove an optional **Product image** in the Add/Edit popup. The preview is local until saved. Products shows a thumbnail; POS cards display the uploaded photo or the default illustration.
- Leave the product's **Internal code** blank to generate a random unused four-digit value; edit it later if needed. Barcode is separate.
- Open **Scan barcode** and scan with a keyboard-mode scanner set to send Enter, or type the full barcode and press Enter. Only an exact barcode match adds to the cart, even if another category is selected. Repeated scans increase quantity subject to stock. The register search matches product name or internal code only, including partial matches. Enter adds one exact match in the selected category; click a card for partial matches.
- **Products → New Product** can record opening stock already on hand. Select the unit first and enter a quantity, or leave it blank for zero. Positive opening stock appears in **Inventory → Stock history**, with cost unknown until verified. Use **Purchase Receiving** for new supplier deliveries; do not count the same stock twice. Editing a product does not change stock.
- Open **Inventory** to enter opening stock for a product with no movements, adjust quantities and record damage. Set a low-stock threshold per product; **Low stock only** filters the list. Use **Product status** to find active or archived products. Archived products stay off the register but retain the balance and movement history; only stock reductions are allowed until reactivated.
- In the product Add/Edit popup, focus **Barcode** and scan with a keyboard-mode scanner. It fills the barcode only and the scanner's Enter does not submit the form. Other product details are entered manually.
- On the register, press Down to move from search to categories and then products; Up returns. Left from the first product column enters the cart when it has items; Down from its last row reaches the keypad, and Right returns toward products. Left on a cart line focuses its trash button. Enter or Space activates the focused button. Left and Right still move the caret in a nonempty search field.
- The register checks available stock before adding items or increasing quantity. A blocked attempt leaves the cart unchanged and shows an alert. Final checkout checks stock again on the server, since another cashier may have sold it.
- Up from register search or from the top controls of a management screen enters the top bar. Left/Right moves across icons, Enter activates one, and Down enters the page.
- In the register, Left from the first category or the left edge of the product grid enters the cart (or Customer if the cart is empty). Down from the last cart line reaches Customer and Order note, then the keypad and checkout. Left/Right moves between the two order tools.
- On other pages and in dialogs, arrows move focus between available controls; Enter activates buttons. Use Tab/Shift+Tab to leave native selects, text areas, date/number fields and searchable dropdowns. They keep their own arrow behavior. Left/Right still moves the caret in text fields.
- An unsaved cart survives refresh in the same tab and sign-in session. This does not auto-save edits to a previously saved order. Use **Park order** to save a server draft without reserving or deducting stock, then reopen it from Orders. Signing out clears the working cart.
- On phones, swipe the page icons in the top bar horizontally if some are off screen.
- **Cash checkout:** Enter the cash received in PKR or choose **Exact amount**. The register displays change, and Laravel rejects a short payment. For credit sales, select an existing customer and choose **Udhar** or **Cash + Udhar**. Card and bank transfer remain historical only. Older receipts retain their original payment method.
- **Receipt:** A finalized sale opens its receipt. Choose **Print receipt** to use the browser print dialog (select your receipt printer/paper size and disable browser headers and footers if enabled). Reopen any finalized receipt using the receipt icon in **Orders**. Older cash receipts do not display tender or change that was never recorded.
- **Retry:** If a save is not confirmed, use **Resolve previous save** and **Retry original submission**. The working cart is locked until the original submission has a known result. The same-tab, same-session recovery also works after a refresh; it is not offline checkout. If the login session has ended, [recover the checkout after signing in again](#recover-a-checkout-after-signing-in-again) before repeating a sale. For an unconfirmed stock movement, use **Retry original stock entry** in the original tab; do not enter it as a new movement.
- In **Orders**, the pencil edits draft orders only. Click a row for read-only order details, or the eye icon for a quick preview.

## Daily Sales Report

Open **Reports** in the top bar. Choose Today, Yesterday or a custom date range (Pakistan time), then apply the date filter. Operator names remain in the transaction history for reference. Summary and payment totals cover all matching finalized orders even when the details are paginated. Drafts are excluded. Use the order or receipt icon to review or print a sale. Historical non-cash payment methods remain visible. The summary also shows cash refunds and net sales after refunds. Switch to **Refunds** for a paginated list and printable receipt. A refund belongs to its posting date and posting cashier. Net sales are not drawer cash or profit.

Use **Sales CSV**, **Refunds CSV** or **Drawer Closing CSV** to download every matching row in the applied date range (not just the current page). Sales use their finalized date and refunds use their posting date. Drawer Closing lists each entire closed shift by closing date, even for shifts that span midnight. Cash out includes supplier payments actually made from the drawer. CSV amounts are PKR; timestamps use Pakistan time.


## Returns and cash drawer

1. Pull both repositories and run `php artisan migrate` in Laravel before running the updated frontend.
2. In **Orders**, choose the Returns icon on a finalized cash sale. Enter the returned quantities and reason. Choose **Restock** only for resellable eligible items. **Review refund** shows what the server will record before you confirm. Refund receipts can be reprinted from the order's refund history or Reports.
3. Before the first cash sale or refund, open **Cash drawer** from the top bar and enter the counted opening cash. An open shift is required by default. Historical sales that were already posted without a shift stay in the Daily Sales Report. Use **Cash in/out** only for manual movements outside sales or refunds. Select **Start closing count**, enter actual cash, and confirm. The saved close shows the shortage, overage or match. Open a new shift before the next checkout or cash refund after closing a shift.
4. If a cash write is not confirmed, use **Check cash action status**. A recorded refund opens the original receipt; a recorded drawer action shows the original result. The original tab can also **Retry original cash action** with the same reference. On a fresh tab, sign in as the same operator to find the previous action. If it is still unposted and you want to start over, confirm **Close without posting**. This prevents delayed posting. If it was recorded in the meantime, the app shows the existing result instead.
5. If the shift changes during a refund, the POS refreshes the drawer and remaining quantities. Review the updated refund before submitting again. Always verify whether the physical cash was handed over; the receipt proves only that the POS recorded it.
6. Update and migrate the backend before running this frontend version. An in-flight reference saved by an older frontend remains a same-tab exact retry; settle any older pending action on its original installation before moving or restoring the POS. Staff permissions are unchanged.

### Daily order numbers

Run the Laravel migration before using the updated frontend. The register shows **New order** until the first successful save. Then the order and receipt show a four-digit sequence that starts at `#0001` each day at midnight Pakistan time. An older draft keeps its number and original day when reopened or paid. In Orders, search by number or combine date and number, e.g. `2026-11-27 #0001`. Older receipts keep their existing labels.

## Purchase Receiving

1. Pull both repositories, run `php artisan migrate` in the backend, then restart the frontend.
2. In **Products**, use Add/Edit to set an optional **Preferred supplier**. The product table shows the link and can be filtered by supplier; **Suppliers** shows the number of linked products.
3. Open **Purchases** from the top bar or **Purchase Receiving** from Inventory. Choose **Receive stock**, select the actual supplier, and pick products by name, barcode, or product code. Products linked to that supplier appear first. Other active products can still be received without changing their preferred supplier.
4. Enter received quantity and per-unit cost for each product, and optionally the supplier invoice reference and a note. **Post receipt** increases stock immediately. Open the saved receipt from the supplier-filtered history or from Inventory's stock history.
5. If the post is not confirmed, retry the original receipt in the same tab instead of entering it again. Stock is posted even if the optional payment is left off.

## Customers and receipt display

Use **Customers** in the top bar to create, view, edit, archive, and search customer records. From the register, open **Customer** to search the saved directory by name, phone, or email, or use **Add new customer** to save and select one without leaving the sale. Choose **No customer** to clear the selection. A sale never requires a customer.

The sales receipt keeps a blank Customer value for an unassigned sale, omits Cashier, and displays a compact date and time on one line in Pakistan time. Existing orders keep their saved names. This release requires the matching backend migration.

## Store Settings

Open the **Settings** gear in the top bar. Set the store name and optionally the address, phone, and a receipt footer. The live preview does not change saved settings until you select **Save settings**. New sales and refund receipts use the saved details; old receipts keep their original store identity. Currency (PKR) and timezone (Asia/Karachi) are read-only. Use the matching backend migration before starting the frontend.

### Receipt paper size

In **Settings → Receipt paper size**, choose **58 mm** or **80 mm**, check the preview, and save. This store-wide default applies to sale and refund printing and reprints after reload. It changes the layout, not the recorded sale, refund, or original receipt brand. Choose the same stock size in the browser/printer driver; the POS does not set driver media or a fixed roll length. Test the fit on the actual printer before going live. Run the matching backend migration to enable the setting.

### Low-stock alerts

The top-bar bell shows the number of active products at or below their inventory threshold. The count includes out-of-stock products, and the badge turns red if any are out of stock. The bell opens **Inventory** filtered to **Low stock only** and **Active only** without changing the working cart. Set thresholds in Inventory. The badge updates after stock-changing actions and roughly once a minute while the tab is visible; returning to the tab refreshes it too. Alerts are in-app only.

### Supplier payments

In **Purchases → Receive stock**, enter the supplier invoice or a distinct delivery reference. A matching reference for the same supplier is blocked; use **Open existing receipt** to check what was posted. Do not post the full invoice again for a split delivery.

Use **Add payment (optional)** for an amount already paid at receiving. Open a purchase receipt to see its total, paid and outstanding amounts, status, and payment history. **Record payment** adds a later installment. Choose **From cash drawer** only when the money came out of the current open shift; the app records the cash-out automatically. Choose **Outside cash drawer** otherwise. Do not also add a manual cash-out for the same payment.

In **Suppliers**, use the cash icon for the supplier's tracked balance and payment history. Older receipts show **Not tracked**, not zero due. They are excluded from these totals and need separate reconciliation. If posting is not confirmed, retry the original entry from the same browser tab and check physical handoff before paying again.

#### Reconcile an older purchase

In **Purchases**, select **Untracked only** and open the receipt. Choose **Reconcile historical balance**. Compare the receipt to the supplier statement and payment records, then enter the verified total already paid, the as-of date (Pakistan time), and an evidence reference. Enter zero only when those records show no payment; leave disputed or undocumented receipts untracked. Review the calculated balance before confirming. This is a one-time, audited entry and does not pay the supplier, update stock, or change any drawer shift. Later installments use **Record payment**. If confirmation is lost, retry the original reconciliation from the same tab rather than entering it again as a payment.

### Gross margin

In **Inventory**, positive stock with no verified cost is marked **Unknown**. Use its **Verify stock cost** action only with a verified total acquisition cost for the quantity shown, and enter your evidence reference. This changes future costing only, not quantities, cash or old sales. For new stock use **Purchase Receiving** with actual costs. **Reports → Gross margin** shows costed revenue, COGS and margin over the selected Pakistan date range. **Partial** means it excludes transactions or lines whose costs are unknown; it is not total store margin. This feature requires the matching backend migration.

### Store logo

In **Settings → Store details**, choose an optional PNG, JPG or WebP (maximum 1 MB and 1600 × 1600 pixels). Preview it at 58 or 80 mm, then select **Save settings**. New sale and refund receipt headers fit it without cropping. **Remove logo** applies to new receipts; older receipts use their saved logo.

### Recover a checkout after signing in again

With the matching migrated Laravel backend, sign in using the same POS account
and choose **Resolve previous save → Check checkout status**. If the sale was
recorded, the original receipt opens. Closing that receipt acknowledges the
attempt. If no payment was recorded, **Close unrecorded attempt** releases the
register without posting a sale. It also prevents a delayed submission of that
attempt. If the original tab still has the checkout details, it can retry the
original attempt instead. Review cash already received before starting over.


## Customer credit (Udhar Khata)

1. In **Register**, select an existing customer before opening **Payment**.
   Choose **Udhar** (no cash) or **Cash + Udhar** and enter only the cash
   received now. Enter an optional due date. Finalizing reduces stock for the
   whole sale and shows cash received and credit on the receipt.
2. Open **Udhar Khata** from the top bar. Find the customer and check the
   outstanding bills and their payment history. For debt imported from another
   ledger, enter a verified **Opening balance** with a reference; this adds
   neither stock nor cash and does not create a sale.
3. Open a cash shift to **Record payment**. The payment is applied to the oldest
   outstanding bill first. It appears in cash-in and on a separate receipt,
   not as another sale. Print or reprint the payment receipt from its history.
4. In **Orders → Returns**, review both **Udhar reduced** and **Cash to return**.
   Only the second amount should be given back from the drawer. Use reasoned
   reversals in Khata instead of deleting history.
5. **Reports** distinguishes new credit, collections and current outstanding.
   The date range applies to posted activity; current outstanding is not a
   historical balance for that range.

**Show or hide Udhar Khata:** Open **Settings → POS modules**, switch **Udhar
Khata** on or off, and choose **Save settings**. Off hides the top-bar icon,
new Udhar checkout choices and the Khata summary. Older receipts and returns
remain available. Turning the module back on restores the ledger view with
its previous balances.

### Online Orders

The truck icon opens **Online Orders**, separate from counter Orders. Filter by status or the beginning of an order reference. Open the detail to see the original items and delivery address, print the packing slip, or record the next fulfillment step. Confirm before expiry, pack, dispatch at handover, and mark delivered after delivery. Cancellation is available only before dispatch and requires a reason. Delivery does not automatically post cash. Requires the matching Laravel fulfillment migration.

**Delivery failed / returned:** In the dispatched detail, record the reason. After physical receipt, enter a unique return reference and per-item received/sellable quantities. Partial receipts are allowed; only inspected sellable items increase stock. The order becomes Returned after all units are accounted for.

**Delivered / COD:** Record courier collection separately from payouts to the store. Record one remittance per statement reference (net cash received, withheld fee, withheld tax), and check the remaining courier balance. This does not touch the counter drawer. Requires the Laravel order resolutions migration.

**Settings → Delivery Zones & Checkout** manages the local Market Select delivery area list, fees, optional estimates and new-order pause. Add an active zone, turn on **Accept new COD orders**, and save. The pause does not affect existing orders or the counter register. Disabling the last area pauses checkout. The Online Orders screen and packing slip show the area accepted at the time of the order.

### Storefront featured product slider

Open **Settings → Featured Product Slider → Add slide**. Enter a product name and display order, choose a PNG, JPEG or WebP photo up to 2 MB and 2400 × 2400 pixels, and leave **Show on storefront** enabled to publish it. Save to show the slide below the storefront hero. Smaller display-order numbers show first. Edit to change a slide, remove it, or switch it off without deleting it. With no active slides, the storefront hides the slider. Slides are promotional and do not change catalog items, prices, or stock. Requires the paired Laravel slider migration and storefront update.

### Closing online COD
Open Online Orders → COD daily close to see paid-out and outstanding courier
balances by Pakistan posting date. This is separate from the counter cash drawer.
For delivered orders, record an already-paid customer refund with its evidence
reference; the POS does not transfer money or return stock as part of this action.
