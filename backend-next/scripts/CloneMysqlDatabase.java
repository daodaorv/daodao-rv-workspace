import java.sql.*;
import java.util.*;

/** 将开发库复制到一次性临时库；只允许目标库名为 daodao_test_run_*。 */
public final class CloneMysqlDatabase {
    private static String q(String name) { return "`" + name.replace("`", "``") + "`"; }
    public static void main(String[] args) throws Exception {
        if (args.length < 5) throw new IllegalArgumentException("usage: host port sourceDb targetDb user [password]");
        String host = args[0], port = args[1], source = args[2], target = args[3], user = args[4];
        String password = args.length >= 6 ? args[5] : "";
        if (!target.matches("daodao_test_run_[a-z0-9]{12,}")) throw new IllegalArgumentException("target database must be daodao_test_run_*");
        String root = "jdbc:mysql://" + host + ":" + port + "/?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        try (Connection c = DriverManager.getConnection(root, user, password)) {
            c.createStatement().execute("CREATE DATABASE " + q(target) + " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
            List<String> tables = new ArrayList<>();
            try (ResultSet rs = c.getMetaData().getTables(source, null, "%", new String[]{"TABLE"})) { while (rs.next()) tables.add(rs.getString("TABLE_NAME")); }
            for (String table : tables) {
                try (Statement s = c.createStatement()) {
                    s.execute("CREATE TABLE " + q(target) + "." + q(table) + " LIKE " + q(source) + "." + q(table));
                    s.execute("INSERT INTO " + q(target) + "." + q(table) + " SELECT * FROM " + q(source) + "." + q(table));
                }
            }
            System.out.println("MYSQL_CLONE_PASS source=" + source + " target=" + target + " tables=" + tables.size());
        }
    }
}
