# BloodLink – Location-Based Blood Donation Platform

BloodLink is a MERN stack web application designed to connect verified hospitals with nearby eligible blood donors using Haversine distance matching, ACID transactions, and role-based access control.

---

## Core Features

### For Hospitals
- **Publish Blood Requests**: Create requests specifying blood group, clinical instructions, search radius (km), and deadline (one selected donor per request).
- **Location-Based Donor Matching (Haversine)**: Filters available, blood-type-compatible donors who satisfy preliminary cooldown/eligibility rules and calculates exact distance via the Haversine formula using stored `latitude`/`longitude` coordinates, delivering bulk in-app notifications.
- **Applicant Management**: Review submitted donor applications (without ranking or suitability scores), select one donor (atomically locking the request to `ASSIGNED` and rejecting remaining applicants), schedule appointments, and confirm completed donations.
- **Reopen or Cancel Requests**: Reopen an `ASSIGNED` request if the selected donor cancels before the deadline, or cancel active requests.
- **Digital Donation Certificates**: Automatically issue verifiable certificates when donations are marked `COMPLETED`.

### For Donors
- **Matching Feed & Interactive Map**: View active, unexpired blood requests matching your blood group within the hospital's radius on a Leaflet + OpenStreetMap view.
- **Preliminary Eligibility & Cooldown Tracking**: Automatic preliminary checks (90-day whole blood donation cooldown, age, weight, blood group, and availability). *Final medical eligibility and compatibility are always determined by qualified hospital staff.*
- **Application Lifecycle & Certificates**: Apply to open requests, withdraw or cancel if needed, track status (`APPLIED`, `SELECTED`, `SCHEDULED`, `COMPLETED`, `REJECTED`, `CANCELLED`), and print/download donation certificates.
- **In-App Notifications**: Receive alerts for matching blood requests, selection/rejection decisions, appointments, and completion.

### For Administrators
- **Hospital Verification**: Review hospital medical licenses, approve or suspend verification, and oversee platform metrics. (Public registration is restricted to `DONOR` and `HOSPITAL`; admin accounts are provisioned via CLI.)

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite, Tailwind CSS, React Router, Axios, Leaflet.js + OpenStreetMap, Lucide Icons |
| **Backend** | Node.js, Express.js, Mongoose |
| **Database** | MongoDB Atlas (compound unique indexes, ACID transactions) |
| **Authentication** | JWT (`jsonwebtoken`), `bcryptjs`, Role-Based & Resource-Ownership Authorization |

---

## Project Structure

```text
BloodLink/
├── backend/
│   ├── src/
│   │   ├── config.js               # Environment validation
│   │   ├── db.js                   # MongoDB connection
│   │   ├── server.js               # Express app & route mounting
│   │   ├── middleware/auth.js      # JWT authentication & RBAC checkRole
│   │   ├── models/                 # Mongoose schemas (6 collections + indexes)
│   │   ├── routes/                 # Express routers (auth, users, hospitals, requests, donations, admin)
│   │   ├── controllers/            # HTTP request/response handlers
│   │   ├── services/               # Transactional & DB business logic
│   │   ├── utils/                  # Eligibility rules, validation, geoValidation, transactions
│   │   └── scripts/                # Admin creation & DB migration scripts
│   ├── tests/                      # Automated backend integration tests (node:test)
│   └── package.json
│
├── frontend/
│   ├── src/
│   │   ├── components/             # Navbar, ProtectedRoute, MapView, donor/, hospital/
│   │   ├── context/AuthContext.jsx # Global JWT session state
│   │   ├── pages/                  # Login, Register, DonorDashboard, HospitalDashboard, AdminDashboard
│   │   ├── services/api.js         # Axios client with Bearer & 401 interceptors
│   │   └── App.jsx                 # Client router & layout
│   └── package.json
```

---

## Getting Started Locally

### 1. Backend Setup
1. Navigate to `backend` and install dependencies:
   ```bash
   cd backend
   npm install
   ```
2. Configure `backend/.env`:
   ```env
   PORT=5000
   DATABASE_URL=your_mongodb_atlas_connection_string
   JWT_SECRET=your_secure_jwt_secret
   ```
   > **Note**: MongoDB transactions require a replica set (such as MongoDB Atlas or a local single-node replica set).
3. *(Optional)* Provision an Admin account via the CLI script:
   ```bash
   npm run create-admin -- admin@example.com StrongPassword123
   ```
4. *(If upgrading existing data)* Run the migration scripts:
   ```bash
   npm run migrate:geo
   npm run migrate:cleanup
   ```
5. Start the backend server:
   ```bash
   npm run dev
   ```
6. Run backend automated tests:
   ```bash
   npm test
   ```

### 2. Frontend Setup
1. Navigate to `frontend` and install dependencies:
   ```bash
   cd ../frontend
   npm install
   ```
2. Configure `frontend/.env`:
   ```env
   VITE_API_BASE_URL=http://localhost:5000/api
   ```
3. Start the frontend dev server:
   ```bash
   npm run dev
   ```
4. Lint & build for production:
   ```bash
   npm run lint
   npm run build
   ```
