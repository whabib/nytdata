# NYT Story Data Sync

A Node.js application designed to run as a scheduled job (e.g., Google Cloud Run Job) that reads the New York Times' public RSS feeds. It fetches the latest stories across multiple sections, parses the bylines into individual authors, and stores the normalized data into a PostgreSQL database using Prisma ORM.

The purpose of this is to cache metadata about NYT articles to support a bluesky labeler I am building. It used the NYT Top Stories API until that was shut down.

The feeds don't give a story's section, so it comes from the URL (`/2026/11/18/us/politics/...` is `us` / `politics`). Stories whose URL names no section, like `/article/...` pages, are skipped. Stories saved from the API keep the section it gave them. Each feed lists only its latest stories (often 20, about a day's worth), so the job should run at least a few times a day.

## Features

* **Multi-Section Polling**: Reads 32 NYT feeds (Arts, Technology, World, etc.; see `feeds.js`).
* **Failure Handling**: A feed or story that fails doesn't stop the others. The run fails if no feed can be read or any story can't be saved.
* **Relational Data**: Implements a many-to-many relationship between Articles and Authors to prevent duplicate author records.
* **Idempotent Execution**: Safely handles duplicate articles using unique URL constraints, making it safe to run continuously on a schedule.

## Prerequisites

* [Node.js](https://nodejs.org/) (v20+ or v26+ recommended)
* A PostgreSQL database instance (local or cloud)

## Installation

1. **Clone the repository** (or navigate to your project directory):
   ```bash
   cd /Users/whabib/code/nytdata
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure Environment Variables**:
   Copy the sample environment file and update it with your actual credentials.
   ```bash
   cp .env.example .env
   ```
   *Open `.env` and configure your `DATABASE_URL`.*

4. **Initialize the Database**:
   Run Prisma migrations to construct the necessary tables (`Article`, `Author`, and the underlying join table) in your PostgreSQL database.
   ```bash
   npx prisma migrate dev --name init
   ```

## Running Locally

To execute the script locally, run the script using Node's built-in environment variable loader:

```bash
node --env-file=.env index.js
```

You should see console output indicating the progress with how many stories were saved.

Run the tests (no database or network needed) with `npm test`. Every pull request runs them, and also builds the container and runs it against an empty database.

## Testing and Verifying the Data

The easiest way to verify that the data was ingested correctly is to use **Prisma Studio**, a local visual editor for your database.

```bash
npx prisma studio
```

This will open a web interface in your browser (typically at `http://localhost:5555`) where you can view your `Article` and `Author` tables, see the generated IDs, and verify that the many-to-many connections were created successfully.