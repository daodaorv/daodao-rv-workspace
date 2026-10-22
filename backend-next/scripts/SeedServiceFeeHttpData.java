import java.sql.*;
import java.time.LocalDateTime;

/** Seeds active fee catalog rows for the isolated complex-fee HTTP closure. */
public final class SeedServiceFeeHttpData {
    public static void main(String[] args) throws Exception {
        if (args.length < 4) throw new IllegalArgumentException("host port database user [password]");
        String url = "jdbc:mysql://" + args[0] + ":" + args[1] + "/" + args[2]
                + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        String password = args.length >= 5 ? args[4] : "";
        try (Connection c = DriverManager.getConnection(url, args[3], password);
             PreparedStatement p = c.prepareStatement(
                     "INSERT INTO value_fee(code,fee_type,name,pricing_unit,price,status,effective_from,effective_to) VALUES(?,?,?,?,?,'active',?,NULL)",
                     Statement.RETURN_GENERATED_KEYS)) {
            insert(p, "HTTP-TOUR-INS-" + System.nanoTime(), "tour_insurance", "旅游保险", "per_person", "30.00");
            long tourInsurance = key(p);
            insert(p, "HTTP-TOUR-SVC-" + System.nanoTime(), "tour_service", "旅游装备", "per_quantity", "15.00");
            long tourService = key(p);
            insert(p, "HTTP-CAMP-INS-" + System.nanoTime(), "campsite_insurance", "营地保险", "per_person", "20.00");
            long campsiteInsurance = key(p);
            insert(p, "HTTP-CAMP-SVC-" + System.nanoTime(), "campsite_service", "营地夜间服务", "per_night", "25.00");
            long campsiteService = key(p);
            System.out.println("SERVICE_FEE_HTTP_FIXTURE_PASS tourInsuranceId=" + tourInsurance
                    + " tourServiceId=" + tourService + " campsiteInsuranceId=" + campsiteInsurance
                    + " campsiteServiceId=" + campsiteService + " tourAmount=1290.00 campsiteAmount=740.00");
        }
    }

    private static void insert(PreparedStatement p, String code, String type, String name, String unit, String price) throws SQLException {
        p.setString(1, code); p.setString(2, type); p.setString(3, name); p.setString(4, unit);
        p.setBigDecimal(5, new java.math.BigDecimal(price)); p.setTimestamp(6, Timestamp.valueOf(LocalDateTime.now().minusMinutes(1))); p.executeUpdate();
    }

    private static long key(PreparedStatement p) throws SQLException {
        try (ResultSet keys = p.getGeneratedKeys()) { if (!keys.next()) throw new SQLException("missing generated fee id"); return keys.getLong(1); }
    }
}
