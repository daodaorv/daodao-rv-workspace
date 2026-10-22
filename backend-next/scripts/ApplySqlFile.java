import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;

/** One-shot local migration runner. Credentials are supplied only as arguments. */
public final class ApplySqlFile {
    public static void main(String[] args) throws Exception {
        if (args.length < 5) {
            throw new IllegalArgumentException("usage: host port database user password sqlFile");
        }
        // PowerShell omits an empty trailing argument. Accept the resulting
        // five-argument form as an empty MySQL password for local development.
        final String password;
        final String sqlFile;
        if (args.length == 5) {
            password = "";
            sqlFile = args[4];
        } else {
            password = args[4];
            sqlFile = args[5];
        }
        String jdbc = "jdbc:mysql://" + args[0] + ":" + args[1] + "/" + args[2]
                + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai"
                + "&allowPublicKeyRetrieval=true";
        String sql = Files.readString(Path.of(sqlFile), StandardCharsets.UTF_8)
                .replaceAll("(?m)^\\s*--.*(?:\\R|$)", "");
        try (Connection connection = DriverManager.getConnection(jdbc, args[3], password);
             Statement statement = connection.createStatement()) {
            connection.setAutoCommit(false);
            for (String raw : sql.split(";")) {
                String command = raw.trim();
                if (!command.isEmpty()) statement.execute(command);
            }
            connection.commit();
            System.out.println("SQL_APPLY_PASS database=" + args[2] + " file=" + Path.of(sqlFile).getFileName());
        } catch (Exception error) {
            throw error;
        }
    }
}
