// Opens a SQLCipher database whose key never leaves the machine: a random 256-bit key, created on first start and
// stored with DPAPI for the current Windows user. Apple platforms and Android use their own key store the same way.
// Needs Microsoft.Data.Sqlite.Core, SQLitePCLRaw.provider.sqlcipher, Zetetic's sqlcipher-windows package in the
// application project (SQLC-006, SQLC-007, docs/databases.md) and System.Security.Cryptography.ProtectedData.
// The license code of Zetetic's build is not in the code (SQLC-008): SQLCipher 4.10+ reads it from a cipher_license
// file next to the library, which the release pipeline writes from a secret, or from CIPHER_LICENSE during
// development. The comments name the rules each line serves.
using System.Runtime.Versioning;
using System.Security.Cryptography;
using Microsoft.Data.Sqlite;
using SQLitePCL;

namespace App.Storage;

[SupportedOSPlatform("windows")]
internal sealed class EncryptedSqliteDatabase
{
    private readonly string _connectionString;
    private readonly string _keyFile;

    // Zetetic's runtime activation: route SQLitePCLRaw to the SQLCipher library. Call once at start-up, before the
    // first connection of any kind (SQLC-007).
    public static void UseSqlCipher() => raw.SetProvider(new SQLite3Provider_sqlcipher());

    public EncryptedSqliteDatabase(string path, string keyFile)
    {
        // No Password keyword: the key goes to SQLCipher as bytes, never as a string (DB-009, SQLC-001).
        // No pooling: a pooled connection is already keyed and keeps decrypted pages after Close.
        _connectionString = new SqliteConnectionStringBuilder
        {
            DataSource = path,
            Mode = SqliteOpenMode.ReadWriteCreate,
            Pooling = false,
        }.ToString();
        _keyFile = keyFile;
    }

    public SqliteConnection Open()
    {
        var connection = new SqliteConnection(_connectionString);
        var key = LoadOrCreateKey(_keyFile);
        try
        {
            connection.Open();
            var handle = connection.Handle ?? throw new InvalidOperationException("The connection has no SQLite handle.");
            // Keying must be the first operation on the connection.
            raw.sqlite3_key(handle, key);
            SqliteDatabase.Execute(connection, "PRAGMA cipher_memory_security = ON;"); // SQLC-003: wipe freed memory
            SqliteDatabase.Execute(connection, "PRAGMA temp_store = MEMORY;");         // SQLC-005: no plaintext temp files
            SqliteDatabase.Configure(connection);                                      // SQLT-001..003
            return connection;
        }
        catch
        {
            connection.Dispose();
            throw;
        }
        finally
        {
            CryptographicOperations.ZeroMemory(key);
        }
    }

    // DPAPI binds the stored key to this Windows user; the file next to the database is useless elsewhere (SQLC-002).
    private static byte[] LoadOrCreateKey(string keyFile)
    {
        if (File.Exists(keyFile))
        {
            return ProtectedData.Unprotect(File.ReadAllBytes(keyFile), optionalEntropy: null, DataProtectionScope.CurrentUser);
        }

        var key = RandomNumberGenerator.GetBytes(32);
        File.WriteAllBytes(keyFile, ProtectedData.Protect(key, optionalEntropy: null, DataProtectionScope.CurrentUser));
        return key;
    }
}
