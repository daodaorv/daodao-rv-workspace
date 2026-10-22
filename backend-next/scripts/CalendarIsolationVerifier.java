import java.sql.*;
import java.util.UUID;

/** 最小真实 MySQL 事务验证器；数据库名由调用脚本生成，绝不使用开发库。 */
public final class CalendarIsolationVerifier {
    public static void main(String[] args) throws Exception {
        String host = args.length > 0 ? args[0] : "127.0.0.1:3307";
        String user = args.length > 1 ? args[1] : "root";
        String password = args.length > 2 ? args[2] : "";
        String db = args.length > 3 ? args[3] : "daodao_test_run_" + UUID.randomUUID().toString().replace("-", "");
        String rootUrl = "jdbc:mysql://" + host + "/?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        String dbUrl = "jdbc:mysql://" + host + "/" + db + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        try (Connection root = DriverManager.getConnection(rootUrl, user, password)) {
            try (Statement s = root.createStatement()) { s.executeUpdate("CREATE DATABASE `" + db + "` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"); }
        }
        try {
            try (Connection c = DriverManager.getConnection(dbUrl, user, password); Statement s = c.createStatement()) {
                s.executeUpdate("CREATE TABLE vehicle_operation_calendar (id BIGINT PRIMARY KEY AUTO_INCREMENT, vehicle_id BIGINT NOT NULL, constraint_type VARCHAR(32) NOT NULL, start_date DATE NOT NULL, end_date DATE NOT NULL, reason VARCHAR(255) NOT NULL, status VARCHAR(24) NOT NULL, source_type VARCHAR(32) NOT NULL, source_id BIGINT NULL, operator_id BIGINT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), KEY idx_vehicle_date (vehicle_id,start_date,end_date,status), KEY idx_source (source_type,source_id,status)) ENGINE=InnoDB");
            }
            try (Connection c = DriverManager.getConnection(dbUrl, user, password)) {
                c.setAutoCommit(false);
                try (PreparedStatement p = c.prepareStatement("INSERT INTO vehicle_operation_calendar(vehicle_id,constraint_type,start_date,end_date,reason,status,source_type,source_id) VALUES(?,?,?,?,?,?,?,?)")) {
                    p.setLong(1, 7); p.setString(2, "rental"); p.setDate(3, Date.valueOf("2026-11-01")); p.setDate(4, Date.valueOf("2026-11-03")); p.setString(5, "rollback-check"); p.setString(6, "active"); p.setString(7, "order"); p.setLong(8, 11); p.executeUpdate();
                }
                c.rollback();
                try (Statement s = c.createStatement(); ResultSet r = s.executeQuery("SELECT COUNT(*) FROM vehicle_operation_calendar")) { r.next(); if (r.getInt(1) != 0) throw new AssertionError("rollback left calendar rows"); }
                c.setAutoCommit(true);
                try (PreparedStatement p = c.prepareStatement("INSERT INTO vehicle_operation_calendar(vehicle_id,constraint_type,start_date,end_date,reason,status,source_type,source_id) VALUES(?,?,?,?,?,?,?,?)")) {
                    p.setLong(1, 7); p.setString(2, "rental"); p.setDate(3, Date.valueOf("2026-11-01")); p.setDate(4, Date.valueOf("2026-11-03")); p.setString(5, "commit-check"); p.setString(6, "active"); p.setString(7, "order"); p.setLong(8, 12); p.executeUpdate();
                }
                String[] types = {"maintenance", "parking", "hosting_self_use"};
                String[] sources = {"maintenance", "static_parking", "hosting_self_use"};
                for (int i = 0; i < types.length; i++) {
                    try (PreparedStatement p = c.prepareStatement("INSERT INTO vehicle_operation_calendar(vehicle_id,constraint_type,start_date,end_date,reason,status,source_type,source_id) VALUES(?,?,?,?,?,?,?,?)")) {
                        p.setLong(1, 7); p.setString(2, types[i]); p.setDate(3, Date.valueOf("2026-11-01")); p.setDate(4, Date.valueOf("2026-11-03")); p.setString(5, types[i] + "-check"); p.setString(6, "active"); p.setString(7, sources[i]); p.setLong(8, 20 + i); p.executeUpdate();
                    }
                }
                try (PreparedStatement p = c.prepareStatement("SELECT COUNT(*) FROM vehicle_operation_calendar WHERE vehicle_id=? AND status='active' AND start_date<=? AND end_date>=?")) {
                    p.setLong(1, 7); p.setDate(2, Date.valueOf("2026-11-02")); p.setDate(3, Date.valueOf("2026-11-02")); try (ResultSet r = p.executeQuery()) { r.next(); if (r.getInt(1) != 4) throw new AssertionError("overlap query did not find all four source locks"); }
                }
                try (PreparedStatement p = c.prepareStatement("UPDATE vehicle_operation_calendar SET status='cancelled' WHERE source_type=? AND source_id=? AND status='active'")) {
                    p.setString(1, "static_parking"); p.setLong(2, 21); if (p.executeUpdate() != 1) throw new AssertionError("parking release did not update exactly one row");
                }
                try (PreparedStatement p = c.prepareStatement("SELECT COUNT(*) FROM vehicle_operation_calendar WHERE status='active' AND source_type <> 'static_parking'")) {
                    try (ResultSet r = p.executeQuery()) { r.next(); if (r.getInt(1) != 3) throw new AssertionError("release changed another source lock"); }
                }
            }
            System.out.println("CALENDAR_ISOLATION_PASS database=" + db);
        } finally {
            try (Connection root = DriverManager.getConnection(rootUrl, user, password); Statement s = root.createStatement()) { s.executeUpdate("DROP DATABASE IF EXISTS `" + db + "`"); }
        }
    }
}
