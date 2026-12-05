// Opens SQLite connections with the settings the baseline expects. SQLite applies most of them per connection, so
// every connection in the app is opened here. Needs Microsoft.Data.Sqlite (Microsoft.Data.Sqlite.Core plus a SQLCipher
// provider when the file is encrypted, see EncryptedSqliteDatabase.cs). The comments name the rules each line serves.
using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using Microsoft.Data.Sqlite;

namespace App.Storage;

internal sealed class SqliteDatabase
{
    private readonly string _connectionString;
    private readonly IReadOnlyList<string> _migrations;

    /// <param name="path">The database file.</param>
    /// <param name="migrations">Schema steps in order, the first is schema.sql. A released step never changes.</param>
    public SqliteDatabase(string path, IReadOnlyList<string> migrations)
    {
        _connectionString = new SqliteConnectionStringBuilder
        {
            DataSource = path,
            Mode = SqliteOpenMode.ReadWriteCreate,
        }.ToString();
        _migrations = migrations;
    }

    public SqliteConnection Open()
    {
        var connection = new SqliteConnection(_connectionString);
        try
        {
            connection.Open();
            Configure(connection);
            return connection;
        }
        catch
        {
            connection.Dispose();
            throw;
        }
    }

    /// <summary>Per-connection settings; SQLite forgets them when the connection closes.</summary>
    public static void Configure(SqliteConnection connection)
    {
        Execute(connection, "PRAGMA foreign_keys = ON;");   // SQLT-001: off by default
        Execute(connection, "PRAGMA busy_timeout = 5000;"); // SQLT-003: wait for a lock instead of failing
        Execute(connection, "PRAGMA journal_mode = WAL;");  // SQLT-002: readers do not wait for a writer
    }

    /// <summary>
    /// Applies the steps above the stored user_version, each in one transaction, so the file a user already has is
    /// upgraded and never recreated (SQLT-005). False when the file comes from a newer version of the app.
    /// </summary>
    public bool TryUpgrade(SqliteConnection connection)
    {
        var current = Convert.ToInt32(Scalar(connection, "PRAGMA user_version;"), CultureInfo.InvariantCulture);
        if (current > _migrations.Count)
        {
            return false;
        }

        for (var version = current; version < _migrations.Count; version++)
        {
            using var transaction = connection.BeginTransaction();
            Execute(connection, _migrations[version], transaction);
            // PRAGMA takes no parameters; the value is the loop counter.
            Execute(connection, string.Create(CultureInfo.InvariantCulture, $"PRAGMA user_version = {version + 1};"), transaction);
            transaction.Commit();
        }

        return true;
    }

    // Values travel as parameters, never inside the SQL text (DB-008).
    public static long CountNotes(SqliteConnection connection, string owner)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT count(*) FROM notes WHERE owner = $owner;";
        command.Parameters.AddWithValue("$owner", owner);
        return Convert.ToInt64(command.ExecuteScalar(), CultureInfo.InvariantCulture);
    }

    [SuppressMessage("Security", "CA2100:Review SQL queries for security vulnerabilities", Justification = "Only constant SQL and the app's own migration steps; values are bound as parameters.")]
    internal static void Execute(SqliteConnection connection, string sql, SqliteTransaction? transaction = null)
    {
        using var command = connection.CreateCommand();
        command.CommandText = sql;
        command.Transaction = transaction;
        command.ExecuteNonQuery();
    }

    private static object? Scalar(SqliteConnection connection, string sql)
    {
        using var command = connection.CreateCommand();
        command.CommandText = sql;
        return command.ExecuteScalar();
    }
}
